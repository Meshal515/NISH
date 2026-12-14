plugins {
    id("com.android.application")
}


/**
 * NISH's versionCode. Android refuses an update whose versionCode is not higher than the installed one
 * (INSTALL_FAILED_VERSION_DOWNGRADE, shown as "App not installed"), so it must only ever grow, whatever branch,
 * workflow or machine builds it. It was 438000 + the workflow's run number, which every branch shares and which
 * starts again if the workflow is renamed: a branch build (1.0.15) ended up above the next releases. Now it is the
 * build time: tens of seconds since 2026-01-01 UTC plus 1,000,000 (above every code ever published, the highest
 * being 438028), the same for every branch, good for some 600 years below Android's limit of 2,100,000,000.
 * CI passes the value it checked (NISH_VERSION_CODE) so every job of a run builds the same one.
 */
fun nishVersionCode(): Int {
    val highestEverPublished = 438_028
    val code = System.getenv("NISH_VERSION_CODE")?.toInt()
        ?: (1_000_000 + (System.currentTimeMillis() / 1000 - 1_767_225_600L) / 10).toInt()
    if (code <= highestEverPublished || code > 2_100_000_000) {
        throw GradleException("versionCode $code is not above $highestEverPublished, the highest NISH ever published")
    }
    return code
}

android {
    // proot for the built-in Linux ships as native libraries and must be extracted to disk to run
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
    namespace = "app.buddy.assistant"
    compileSdk = 36

    defaultConfig {
        // Never changes: Android updates an app only within the same package, signed by the same key.
        applicationId = "app.nish.hub"
        minSdk = 30
        targetSdk = 36
        versionCode = nishVersionCode()
        // what the user reads; the build number of the CI run (NISH_BUILD), or "dev" for a local build
        versionName = System.getenv("NISH_VERSION_NAME") ?: "1.0.${System.getenv("NISH_BUILD") ?: "0-dev"}"
    }

    // Release signing comes from environment variables (GitHub Actions secrets; never from the repository). Every
    // NISH ever published is signed by one key (tools/nish/release-cert.sha256): an APK signed by any other cannot
    // install over NISH ("App not installed"). So a release without that key does not build, unless the build says
    // in so many words that it is a throwaway for tests (NISH_ALLOW_TEST_KEY=1: CI without secrets, a fork).
    val keystorePath = System.getenv("BUDDY_KEYSTORE")
    val testKeyAllowed = System.getenv("NISH_ALLOW_TEST_KEY") == "1"
    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("BUDDY_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("BUDDY_KEY_ALIAS") ?: "buddy"
                keyPassword = System.getenv("BUDDY_KEY_PASSWORD") ?: System.getenv("BUDDY_KEYSTORE_PASSWORD")
                // APK Signature Scheme v2, as every NISH release so far. Not v3: with minSdk 30 both AGP and apksigner
                // then write v3 alone and drop v2 (seen on the Beta builds); v3 is for rotating the key, not needed now
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = false
                enableV4Signing = false
            }
        }
    }
    if (keystorePath == null && !testKeyAllowed && gradle.startParameter.taskNames.any { it.contains("Release") }) {
        throw GradleException("A NISH release needs its signing key (BUDDY_KEYSTORE…). For a throwaway test build " +
            "that can never update a real NISH, set NISH_ALLOW_TEST_KEY=1.")
    }

    // github: the release on GitHub, which updates itself from GitHub releases.
    // fdroid: built and signed by F-Droid from this source; the same app without the self-updater (F-Droid updates it).
    flavorDimensions += "store"
    productFlavors {
        create("github") { dimension = "store" }
        create("fdroid") { dimension = "store" }
    }

    // No Google-only dependency blob and no git details in the APK: F-Droid requires the first, and both keep the
    // fdroid APK the same whoever builds it (F-Droid's reproducible build compares its APK with the one on GitHub).
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    // the engine archive is already compressed
    androidResources {
        noCompress += "bin"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            vcsInfo.include = false
            signingConfig = signingConfigs.getByName(if (keystorePath != null) "release" else "debug")
        }
    }

    // the formula engine (JLaTeXMath), kept as source under third_party/ (see third_party/README.md)
    sourceSets {
        getByName("main") {
            java.srcDir("../third_party/jlatexmath/java")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }

    buildFeatures {
        buildConfig = false
    }
}
