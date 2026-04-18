/* eslint-disable @typescript-eslint/naming-convention */
"use strict";

// Reference: https://github.com/tomoki1207/vscode-pdfviewer/blob/main/lib/main.js
(function () {
  const CursorTool = { SELECT: 0, HAND: 1, ZOOM: 2 };
  const SpreadMode = { UNKNOWN: -1, NONE: 0, ODD: 1, EVEN: 2 };
  const ScrollMode = {
    UNKNOWN: -1,
    VERTICAL: 0,
    HORIZONTAL: 1,
    WRAPPED: 2,
    PAGE: 3,
  };
  const SidebarView = {
    UNKNOWN: -1,
    NONE: 0,
    THUMBS: 1,
    OUTLINE: 2,
    ATTACHMENTS: 3,
    LAYERS: 4,
  };
  let ColorThemes = {
    default: { fontColor: "black", bgColor: "white" },
    light: { fontColor: "black", bgColor: "#F5F5DC" },
    dark: { fontColor: "#FBF0D9", bgColor: "#4B4B4B" },
  };

  // @ts-ignore
  const vscode = acquireVsCodeApi();
  let globalPdfViewerState = {
    colorTheme: "default",
    containerScrollLeft: 0,
    containerScrollTop: 0,
    currentScaleValue: "auto",
    pdfCursorTools: CursorTool.SELECT,
    pdfViewerScrollMode: ScrollMode.VERTICAL,
    pdfViewerSpreadMode: SpreadMode.NONE,
    pdfSidebarView: SidebarView.NONE,
  };
  let firstLoaded = true;

  function updatePdfViewerState() {
    const pdfViewerState = vscode.getState() || globalPdfViewerState;

    if (ColorThemes[pdfViewerState.colorTheme] === undefined) {
      pdfViewerState.colorTheme = Object.keys(ColorThemes)[0];
    }
    pdfjsLib.ViewerFontColor = ColorThemes[pdfViewerState.colorTheme].fontColor;
    pdfjsLib.ViewerBgColor = ColorThemes[pdfViewerState.colorTheme].bgColor;

    PDFViewerApplication.pdfViewer.currentScaleValue =
      pdfViewerState.currentScaleValue;
    PDFViewerApplication.pdfCursorTools.switchTool(
      pdfViewerState.pdfCursorTools,
    );
    PDFViewerApplication.pdfViewer.scrollMode =
      pdfViewerState.pdfViewerScrollMode;
    PDFViewerApplication.pdfViewer.spreadMode =
      pdfViewerState.pdfViewerSpreadMode;
    PDFViewerApplication.pdfSidebar.setInitialView(
      pdfViewerState.pdfSidebarView,
    );
    PDFViewerApplication.pdfSidebar.switchView(pdfViewerState.pdfSidebarView);
    document.getElementById("viewerContainer").scrollLeft =
      pdfViewerState.containerScrollLeft;
    document.getElementById("viewerContainer").scrollTop =
      pdfViewerState.containerScrollTop;
    PDFViewerApplication.pdfViewer.refresh();
  }

  function backupPdfViewerState() {
    if (PDFViewerApplication.pdfViewer.currentScaleValue !== null) {
      console.log(PDFViewerApplication.pdfViewer.currentScaleValue);
      globalPdfViewerState.currentScaleValue =
        PDFViewerApplication.pdfViewer.currentScaleValue;
    }
    globalPdfViewerState.pdfViewerScrollMode =
      PDFViewerApplication.pdfViewer.scrollMode;
    globalPdfViewerState.pdfViewerSpreadMode =
      PDFViewerApplication.pdfViewer.spreadMode;
    globalPdfViewerState.pdfSidebarView =
      PDFViewerApplication.pdfSidebar.visibleView;
    globalPdfViewerState.containerScrollLeft =
      document.getElementById("viewerContainer").scrollLeft || 0;
    globalPdfViewerState.containerScrollTop =
      document.getElementById("viewerContainer").scrollTop || 0;
    vscode.setState(globalPdfViewerState);
    vscode.postMessage({
      type: "saveState",
      content: globalPdfViewerState,
    });
  }

  function updateColorThemes(themes) {
    ColorThemes = themes;
    // set global css
    const style = document.createElement("style");
    for (const theme in ColorThemes) {
      // sanitize theme name
      if (theme.match(/^[a-zA-Z0-9-_]+$/) === null) {
        continue;
      }
      // sanitize color value
      if (ColorThemes[theme].fontColor.match(/^#[0-9a-fA-F]{6}$/) === null) {
        continue;
      }
      if (ColorThemes[theme].bgColor.match(/^#[0-9a-fA-F]{6}$/) === null) {
        continue;
      }
      // update css
      style.innerHTML += `
                #theme-${theme}::before {
                    background-color: ${ColorThemes[theme].bgColor};
                }
            `;
    }
    document.head.appendChild(style);
  }

  function enableThemeToggleButton(initIndex = 0) {
    // create toggle theme button
    const button = document.createElement("button");
    button.setAttribute("class", "toolbarButton hiddenMediumView");
    button.setAttribute("theme-index", initIndex);
    button.setAttribute("tabindex", "30");
    // set button theme attribute
    const setAttribute = (index) => {
      const theme = Object.keys(ColorThemes)[index];
      globalPdfViewerState.colorTheme = theme;
      button.innerHTML = `<span>${theme}</span>`;
      button.setAttribute("title", `Theme: ${theme}`);
      button.setAttribute("id", `theme-${theme}`);
    };
    button.addEventListener("click", () => {
      const index = Number(button.getAttribute("theme-index"));
      const next = (index + 1) % Object.keys(ColorThemes).length;
      button.setAttribute("theme-index", next);
      setAttribute(next);
      backupPdfViewerState();
      updatePdfViewerState();
    });
    setAttribute(initIndex);
    //
    const container = document.getElementById("toolbarViewerRight");
    const firstChild = document.getElementById("openFile");
    container.insertBefore(button, firstChild);
  }

  async function updatePdf(pdf) {
    const doc = await pdfjsLib.getDocument({
      data: pdf,
      cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.10.111/cmaps/",
      cMapPacked: true,
    }).promise;
    if (firstLoaded) {
      firstLoaded = false;
    } else {
      backupPdfViewerState();
    }
    PDFViewerApplication.load(doc);
  }

  // Reference: https://github.com/James-Yu/LaTeX-Workshop/blob/master/viewer/latexworkshop.ts#L306
  function syncCode(pdf) {
    const _idx = Math.ceil(pdf.length / 2) - 1;
    const container = document.getElementById("viewerContainer");
    const maxScrollX = window.innerWidth * 0.9;
    const minScrollX = window.innerWidth * 0.1;
    const pageNum = pdf[_idx].page;
    const h = pdf[_idx].h;
    const v = pdf[_idx].v;
    const page = document.getElementsByClassName("page")[pageNum - 1];
    if (page === null || page === undefined) {
      return;
    }
    const { viewport } = PDFViewerApplication.pdfViewer.getPageView(
      pageNum - 1,
    );
    let [left, top] = viewport.convertToPdfPoint(h, v);
    let scrollX = page.offsetLeft + left;
    scrollX = Math.min(scrollX, maxScrollX);
    scrollX = Math.max(scrollX, minScrollX);
    const scrollY = page.offsetTop + page.offsetHeight - top;
    if (PDFViewerApplication.pdfViewer.scrollMode === 1) {
      // horizontal scrolling
      container.scrollLeft = page.offsetLeft;
    } else {
      // vertical scrolling
      container.scrollTop = scrollY - document.body.offsetHeight * 0.4;
    }
    backupPdfViewerState();
  }

  //Reference: https://github.com/overleaf/overleaf/blob/main/services/web/frontend/js/features/pdf-preview/util/pdf-js-wrapper.js#L163
  function syncPdf(pageElem, pageNum, clientX, clientY, innerText) {
    const pageCanvas = pageElem.querySelector("canvas");
    const pageRect = pageCanvas.getBoundingClientRect();
    const { viewport } = PDFViewerApplication.pdfViewer.getPageView(
      pageNum - 1,
    );
    const dx = clientX - pageRect.left;
    const dy = clientY - pageRect.top;
    let [left, top] = viewport.convertToPdfPoint(dx, dy);
    top = viewport.viewBox[3] - top;
    vscode.postMessage({
      type: "syncPdf",
      content: {
        page: Number(pageNum),
        h: left,
        v: top,
        identifier: innerText,
      },
    });
    backupPdfViewerState();
  }

  window.addEventListener(
    "load",
    async () => {
      // init pdf.js configuration
      PDFViewerApplication.initializedPromise.then(() => {
        const { eventBus, _boundEvents } = PDFViewerApplication;
        // eventBus._off("beforeprint", _boundEvents.beforePrint);
        eventBus.on("documentloaded", updatePdfViewerState);
        // backup scale
        eventBus._on("scalechanged", backupPdfViewerState);
        eventBus._on("zoomin", backupPdfViewerState);
        eventBus._on("zoomout", backupPdfViewerState);
        eventBus._on("zoomreset", backupPdfViewerState);
        // backup scroll/spread mode
        eventBus._on("switchscrollmode", backupPdfViewerState);
        eventBus._on("scrollmodechanged", backupPdfViewerState);
        eventBus._on("switchspreadmode", backupPdfViewerState);
        vscode.postMessage({ type: "ready" });
      });

      // ── Style injection ──
      const toolbarStyle = document.createElement("style");
      toolbarStyle.innerHTML = `
        /* ── Toolbar base ── */
        #toolbarViewer {
          background: #ffffff !important;
          border-bottom: 1px solid #e0e0e0 !important;
          box-shadow: none !important;
          height: 36px !important;
          min-height: 36px !important;
          max-height: 36px !important;
          display: flex !important;
          align-items: center !important;
          padding: 0 8px !important;
          position: relative !important;
          overflow: visible !important;
        }

        /* ── All text black ── */
        #toolbarViewer * {
          color: #1a1a1a !important;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
          font-size: 12px !important;
          white-space: nowrap !important;
        }

        /* ── Left: anchor to left ── */
        #toolbarViewerLeft {
          display: flex !important;
          align-items: center !important;
          gap: 2px !important;
          flex: 0 0 auto !important;
        }

        /* ── Middle: true center of toolbar ── */
        #toolbarViewerMiddle {
          position: absolute !important;
          left: 0 !important;
          right: 0 !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 4px !important;
          pointer-events: none !important;
        }
        #toolbarViewerMiddle * {
          pointer-events: all !important;
        }

        /* ── Right: anchor to right ── */
        #toolbarViewerRight {
          display: flex !important;
          align-items: center !important;
          gap: 2px !important;
          margin-left: auto !important;
          flex: 0 0 auto !important;
        }

        /* ── Buttons ── */
        .toolbarButton {
          background: transparent !important;
          border: none !important;
          border-radius: 5px !important;
          padding: 2px 4px !important;
          cursor: pointer !important;
          width: 26px !important;
          height: 26px !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          flex-shrink: 0 !important;
        }
        .toolbarButton::before {
          filter: invert(1) brightness(0.15) !important;
        }
        .toolbarButton:hover {
          background: #f0f0f0 !important;
        }
        .toolbarButton.toggled,
        .toolbarButton[aria-pressed="true"] {
          background: #0078d4 !important;
        }
        .toolbarButton.toggled::before,
        .toolbarButton[aria-pressed="true"]::before {
          filter: brightness(10) !important;
        }

        /* ── Page number ── */
        #pageNumber {
          width: 34px !important;
          height: 22px !important;
          text-align: center !important;
          border-radius: 5px !important;
          border: 1px solid #d0d0d0 !important;
          background: #f5f5f5 !important;
          color: #1a1a1a !important;
          padding: 0 2px !important;
          font-size: 12px !important;
        }
        #numPages {
          color: #888 !important;
          font-size: 12px !important;
        }

        /* ── Zoom container: clips the native arrow overflow ── */
        #scaleSelectContainer {
          display: flex !important;
          align-items: center !important;
          flex-shrink: 0 !important;
          width: 130px !important;         /* visible width */
          height: 26px !important;
          border: 1px solid #d0d0d0 !important;
          border-radius: 5px !important;
          background: #f5f5f5 !important;
          overflow: hidden !important;     /* hides the native arrow that bleeds out */
          position: relative !important;
        }

        /* ── Select: wider than container to push native arrow out of view ── */
        #scaleSelect {
          width: 155px !important;
          height: 26px !important;
          border: none !important;
          background: transparent !important;
          color: #1a1a1a !important;
          font-size: 12px !important;
          padding: 0 0 0 0 !important;
          cursor: pointer !important;
          appearance: none !important;
          -webkit-appearance: none !important;
          position: absolute !important;
          left: 0 !important;
          top: 0 !important;
          /* Center text within the visible 130px window by indenting from left */
          text-indent: 18px !important;   /* adjust this value until centered */
          direction: ltr !important;
        }



        /* ── Separators ── */
        .verticalToolbarSeparator {
          background: #d8d8d8 !important;
          width: 1px !important;
          height: 16px !important;
          margin: 0 4px !important;
        }

        /* ── Page viewer background: light gray instead of black ── */
        #viewerContainer {
          background-color: #f0f0f0 !important;
        }

        /* ── Thinner gap between pages ── */
        .page {
          margin: 2px auto !important;
          border: none !important;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1) !important;
          border-radius: 1px !important;
        }


        /* ── Remove the default hard black border around each page ── */
        .page canvas {
          border: none !important;
          display: block !important;
        }


      `;
      document.head.appendChild(toolbarStyle);

      // ── DOM cleanup (buttons only, no restructuring) ──
      setTimeout(() => {
        // Remove unwanted buttons by title
        [
          "Text",
          "Draw",
          "Add or edit images",
          "Highlight",
          "Add a text annotation",
          "Add or edit a stamp annotation",
          "print",
          "save",
          "Download",
        ].forEach((title) => {
          const el = document.querySelector(`[title="${title}"]`);
          if (!el) return;
          const prev = el.previousElementSibling;
          const next = el.nextElementSibling;
          el.remove();
          if (prev?.classList.contains("verticalToolbarSeparator"))
            prev.remove();
          if (next?.classList.contains("verticalToolbarSeparator"))
            next.remove();
        });

        // Remove unwanted buttons by ID
        [
          "print",
          "download",
          "openFile",
          "editorFreeText",
          "editorInk",
          "editorStamp",
          "editorHighlight",
        ].forEach((id) => {
          const el = document.getElementById(id);
          if (!el) return;
          const prev = el.previousElementSibling;
          const next = el.nextElementSibling;
          el.remove();
          if (prev?.classList.contains("verticalToolbarSeparator"))
            prev.remove();
          if (next?.classList.contains("verticalToolbarSeparator"))
            next.remove();
        });

        // Move zoom controls into middle section
        const mid = document.getElementById("toolbarViewerMiddle");
        const zoomOut = document.getElementById("zoomOut");
        const scaleSel = document.getElementById("scaleSelectContainer");
        const zoomIn = document.getElementById("zoomIn");
        if (mid && zoomOut && scaleSel && zoomIn) {
          mid.appendChild(zoomOut);
          mid.appendChild(scaleSel);
          mid.appendChild(zoomIn);
        }

        // Move tools button to end of right section
        const toolsBtn = document.getElementById("secondaryToolbarToggle");
        const rightSec = document.getElementById("toolbarViewerRight");
        if (toolsBtn && rightSec) rightSec.appendChild(toolsBtn);
      }, 800);

      // add message listener
      window.addEventListener("message", async (e) => {
        const message = e.data;
        switch (message.type) {
          case "update":
            updatePdf(message.content);
            break;
          case "syncCode":
            syncCode(message.content);
            break;
          case "initState":
            if (message.content !== undefined) {
              Object.assign(globalPdfViewerState, message.content);
            }
            if (message.colorThemes !== undefined) {
              updateColorThemes(message.colorThemes);
            }
            updatePdfViewerState();
            enableThemeToggleButton(
              Object.keys(ColorThemes).indexOf(globalPdfViewerState.colorTheme),
            );
            break;
          default:
            break;
        }
      });

      // add mouse double click listener
      window.addEventListener("dblclick", (e) => {
        const pageElem = e.target.parentElement.parentElement;
        const pageNum = pageElem.getAttribute("data-page-number");
        if (pageNum === null || pageNum === undefined) {
          return;
        }
        syncPdf(pageElem, pageNum, e.clientX, e.clientY, e.target.innerText);
      });

      // Display Error Message
      window.onerror = () => {
        const msg = document.createElement("body");
        msg.innerText =
          "An error occurred while loading the file. Please open it again.";
        document.body = msg;
      };
    },
    { once: true },
  );
})();
