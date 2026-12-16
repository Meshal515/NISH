import { createContext, use } from "react";

/**
 * Where popups mount. Unset means this document's body. A thread pop-out sets its own window's
 * body, because a popup left in the main window opens on the wrong screen.
 */
export const PortalContainerContext = createContext<HTMLElement | undefined>(undefined);

export const usePortalContainer = () => use(PortalContainerContext);

/**
 * True when rendering inside a `z-50` modal surface (such as `AppRouteModal` or `Dialog`).
 * Portaled sheets (`--z-sheet: 46`) read this so they elevate to `z-[60]` above the modal
 * instead of mounting invisibly behind it.
 */
export const ModalOverlayLayerContext = createContext(false);

export const useInsideModalOverlay = () => use(ModalOverlayLayerContext);
