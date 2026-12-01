import { useMemo, useState } from "react";

import {
  MIME_TYPES,
  randomId,
  viewportCoordsToSceneCoords,
} from "@excalidraw/common";
import {
  CaptureUpdateAction,
  isImageElement,
  newElementWith,
  newImageElement,
} from "@excalidraw/element";

import type { FileId } from "@excalidraw/element/types";

import { t } from "../i18n";
import { getDataURL_sync } from "../data/blob";

import { Dialog } from "./Dialog";
import { FilledButton } from "./FilledButton";

import { MAX_MARKDOWN_LENGTH, renderMarkdownToSvg } from "./markdown";

import "./MarkdownDialog.scss";

import type { AppClassProperties, BinaryFileData } from "../types";

const getMarkdownElement = (app: AppClassProperties) => {
  const selected = app.scene.getSelectedElements(app.state);
  if (selected.length !== 1 || !isImageElement(selected[0])) {
    return null;
  }
  const markdown = selected[0].customData?.markdown;
  return typeof markdown === "string"
    ? { element: selected[0], markdown }
    : null;
};

export const MarkdownDialog = ({
  app,
  onClose,
}: {
  app: AppClassProperties;
  onClose: () => void;
}) => {
  const selectedMarkdown = getMarkdownElement(app);
  const [markdown, setMarkdown] = useState(selectedMarkdown?.markdown ?? "");
  const [error, setError] = useState("");
  const preview = useMemo(
    () => renderMarkdownToSvg(markdown.slice(0, MAX_MARKDOWN_LENGTH)),
    [markdown],
  );
  const isTooLong = markdown.length > MAX_MARKDOWN_LENGTH;

  const onInsert = () => {
    if (!markdown.trim() || isTooLong) {
      return;
    }

    try {
      const latestElement = selectedMarkdown
        ? app.api
            .getSceneElements()
            .find((element) => element.id === selectedMarkdown.element.id)
        : undefined;
      const fileId = randomId() as FileId;
      const fileData: BinaryFileData = {
        id: fileId,
        mimeType: MIME_TYPES.svg,
        dataURL: getDataURL_sync(preview.svg, MIME_TYPES.svg),
        created: Date.now(),
        version: 1,
      };
      app.api.addFiles([fileData]);

      const base = app.api.getAppState();
      const center = viewportCoordsToSceneCoords(
        {
          clientX: base.offsetLeft + base.width / 2,
          clientY: base.offsetTop + base.height / 2,
        },
        base,
      );
      const element = latestElement
        ? {
            ...newElementWith(latestElement, {
              width: preview.width,
              height: preview.height,
              customData: {
                ...latestElement.customData,
                markdown,
              },
            }),
            fileId,
            scale: [1, 1] as [number, number],
            crop: null,
          }
        : newImageElement({
            type: "image",
            x: center.x - preview.width / 2,
            y: center.y - preview.height / 2,
            width: preview.width,
            height: preview.height,
            fileId,
            status: "saved",
            scale: [1, 1],
            crop: null,
            customData: { markdown },
          });
      const sceneElements = app.api.getSceneElementsIncludingDeleted();
      const elements = latestElement
        ? sceneElements.map((item) =>
            item.id === latestElement.id ? element : item,
          )
        : [...sceneElements, element];

      app.api.updateScene({
        elements,
        appState: {
          openDialog: null,
          selectedElementIds: { [element.id]: true },
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    } catch (insertError) {
      console.error("Failed to insert Markdown object", insertError);
      setError(t("markdown.insertError"));
      return;
    }
    onClose();
  };

  return (
    <Dialog
      className="MarkdownDialog"
      size="wide"
      title={t(selectedMarkdown ? "markdown.editTitle" : "markdown.title")}
      onCloseRequest={onClose}
    >
      <div className="MarkdownDialog__body">
        <div className="MarkdownDialog__editor">
          <label htmlFor="markdown-source">{t("markdown.source")}</label>
          <textarea
            id="markdown-source"
            autoFocus
            value={markdown}
            onChange={(event) => {
              setMarkdown(event.target.value);
              setError("");
            }}
            placeholder={t("markdown.placeholder")}
            spellCheck={false}
          />
          <div className="MarkdownDialog__hint">{t("markdown.hint")}</div>
        </div>
        <div className="MarkdownDialog__preview">
          <div className="MarkdownDialog__previewTitle">
            {t("markdown.preview")}
          </div>
          <div className="MarkdownDialog__previewCanvas">
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                preview.svg,
              )}`}
              alt={t("markdown.preview")}
            />
          </div>
        </div>
      </div>
      {(error || isTooLong) && (
        <div className="MarkdownDialog__error" role="alert">
          {error || t("markdown.tooLong")}
        </div>
      )}
      <div className="MarkdownDialog__actions">
        <FilledButton
          variant="outlined"
          onClick={onClose}
          label={t("buttons.cancel")}
        >
          {t("buttons.cancel")}
        </FilledButton>
        <FilledButton
          onClick={onInsert}
          label={t(selectedMarkdown ? "markdown.update" : "markdown.insert")}
          disabled={!markdown.trim() || isTooLong}
        >
          {t(selectedMarkdown ? "markdown.update" : "markdown.insert")}
        </FilledButton>
      </div>
    </Dialog>
  );
};
