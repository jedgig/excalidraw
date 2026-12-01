import {
  clearAppStateForLocalStorage,
  getDefaultAppState,
} from "@excalidraw/excalidraw/appState";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";

import { STORAGE_KEYS } from "../app_constants";

import {
  DEFAULT_PAGE_ID,
  getPageAppStateStorageKey,
  getPageElementsStorageKey,
} from "./pageNavigation";

export const saveUsernameToLocalStorage = (username: string) => {
  try {
    localStorage.setItem(
      STORAGE_KEYS.LOCAL_STORAGE_COLLAB,
      JSON.stringify({ username }),
    );
  } catch (error: any) {
    // Unable to access window.localStorage
    console.error(error);
  }
};

export const importUsernameFromLocalStorage = (): string | null => {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_COLLAB);
    if (data) {
      return JSON.parse(data).username;
    }
  } catch (error: any) {
    // Unable to access localStorage
    console.error(error);
  }

  return null;
};

export const importFromLocalStorage = (pageId?: string) => {
  let savedElements = null;
  let savedState = null;

  try {
    if (pageId) {
      savedElements = localStorage.getItem(getPageElementsStorageKey(pageId));
      savedState = localStorage.getItem(getPageAppStateStorageKey(pageId));
      if (!savedElements && pageId === DEFAULT_PAGE_ID) {
        savedElements = localStorage.getItem(
          STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS,
        );
        savedState = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE);
      }
    } else {
      savedElements = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS);
      savedState = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE);
    }
  } catch (error: any) {
    // Unable to access localStorage
    console.error(error);
  }

  let elements: ExcalidrawElement[] = [];
  if (savedElements) {
    try {
      elements = JSON.parse(savedElements);
    } catch (error: any) {
      console.error(error);
      // Do nothing because elements array is already empty
    }
  }

  let appState = null;
  if (savedState) {
    try {
      appState = {
        ...getDefaultAppState(),
        ...clearAppStateForLocalStorage(
          JSON.parse(savedState) as Partial<AppState>,
        ),
      };
    } catch (error: any) {
      console.error(error);
      // Do nothing because appState is already null
    }
  }
  return { elements, appState };
};

export const savePageDataToLocalStorage = (
  pageId: string,
  elements: ExcalidrawElement[],
  appState: Partial<AppState> | null,
) => {
  try {
    localStorage.setItem(
      getPageElementsStorageKey(pageId),
      JSON.stringify(elements),
    );
    localStorage.setItem(
      getPageAppStateStorageKey(pageId),
      JSON.stringify(appState ? clearAppStateForLocalStorage(appState) : null),
    );
  } catch (error) {
    console.error(`Unable to save page ${pageId}`, error);
    throw error;
  }
};

export const removePageDataFromLocalStorage = (pageId: string) => {
  try {
    localStorage.removeItem(getPageElementsStorageKey(pageId));
    localStorage.removeItem(getPageAppStateStorageKey(pageId));
    if (pageId === DEFAULT_PAGE_ID) {
      localStorage.removeItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS);
      localStorage.removeItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE);
    }
  } catch (error) {
    console.error(`Unable to remove page ${pageId}`, error);
    throw error;
  }
};

export const getElementsStorageSize = () => {
  try {
    const elements = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_ELEMENTS);
    const elementsSize = elements?.length || 0;
    return elementsSize;
  } catch (error: any) {
    console.error(error);
    return 0;
  }
};

export const getTotalStorageSize = () => {
  try {
    const appState = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_APP_STATE);
    const collab = localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_COLLAB);

    const appStateSize = appState?.length || 0;
    const collabSize = collab?.length || 0;

    return appStateSize + collabSize + getElementsStorageSize();
  } catch (error: any) {
    console.error(error);
    return 0;
  }
};
