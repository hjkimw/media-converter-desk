import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_IMAGE_OPTIONS } from "@/constants/media";
import { MediaWorkspace } from "./media-workspace";
import { useMediaStore } from "@/stores/media-store";
import type { UploadedMedia } from "@/types/media";
import { processImageInBrowser } from "@/lib/image/process-image";
import { getFileRelativePath } from "@/lib/media/archive";
import { saveAs } from "file-saver";
import { buildOnboardingCookie } from "@/lib/onboarding";

vi.mock("file-saver", () => ({
  saveAs: vi.fn(),
}));

vi.mock("@/lib/image/process-image", () => ({
  processImageInBrowser: vi.fn(async (_file, _options, _metadata, onProgress?: (progress: number) => void) => {
    onProgress?.(100);

    return {
      blob: new Blob(["converted"], { type: "image/webp" }),
      objectUrl: "blob:converted",
      outputName: "sample.webp",
      size: 1,
      mimeType: "image/webp",
      width: 100,
      height: 80,
    };
  }),
}));

/** 숫자만 따로 강조해 문구가 두 요소로 나뉘므로 문단 전체의 글자로 찾습니다. */
function getSelectedCount(text: string) {
  return screen.getByText((_, element) => element?.tagName === "P" && element.textContent === text);
}

describe("MediaWorkspace", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn((file: File) => `blob:${file.name}`),
    });
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    useMediaStore.setState({
      items: [],
      selectedId: undefined,
      archiveName: "",
    });
    vi.mocked(processImageInBrowser).mockClear();
    vi.mocked(saveAs).mockClear();
  });

  it("removes the current-job card and legacy metadata/sidebar cards", () => {
    render(<MediaWorkspace />);

    expect(screen.queryByText("Current job")).not.toBeInTheDocument();
    expect(screen.queryByText("Processing boundary")).not.toBeInTheDocument();
    expect(screen.queryByText("Metadata")).not.toBeInTheDocument();
    expect(screen.queryByText("Before / After")).not.toBeInTheDocument();
  });

  it("does not render a separate job status card when an item is selected", () => {
    useMediaStore.setState({
      items: [createItem({ id: "sample", name: "sample.png" })],
      selectedId: "sample",
    });

    render(<MediaWorkspace />);

    expect(screen.queryByText("Job status")).not.toBeInTheDocument();
    expect(screen.queryByText("Processing")).not.toBeInTheDocument();
  });

  it("renders reference-style summary metrics", () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "image-a", name: "image-a.png", type: "image", size: 1024 }),
        createItem({ id: "image-b", name: "image-b.png", type: "image", size: 2048, withResult: true }),
        createItem({ id: "video-a", name: "video-a.mp4", type: "video", size: 4096 }),
      ],
      selectedId: "image-a",
    });

    render(<MediaWorkspace />);

    expect(screen.getByTestId("metric-total")).toHaveTextContent("3");
    expect(screen.getByTestId("metric-images")).toHaveTextContent("2");
    expect(screen.getByTestId("metric-videos")).toHaveTextContent("1");
    expect(getSelectedCount("0개 선택")).toBeInTheDocument();
    expect(screen.getByTestId("metric-converted")).toHaveTextContent("1");
    expect(screen.getByTestId("metric-input-total-size")).toHaveTextContent("7.0 KB");
    expect(screen.getByTestId("metric-output-total-size")).toHaveTextContent("512 B");

    fireEvent.click(screen.getByLabelText("image-a.png 선택"));
    expect(getSelectedCount("1개 선택")).toBeInTheDocument();
  });

  it("keeps settings in an animated collapsible drawer", () => {
    render(<MediaWorkspace />);

    const drawer = screen.getByTestId("settings-drawer");
    const settingsButton = screen.getByRole("button", { name: "변환 설정" });

    expect(drawer).toHaveAttribute("data-state", "closed");
    expect(settingsButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(settingsButton);
    expect(drawer).toHaveAttribute("data-state", "open");
    expect(screen.getByRole("button", { name: "변환 설정" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("파일 이름")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "설정 닫기" }));
    expect(drawer).toHaveAttribute("data-state", "closed");
  });

  it("converts checked unconverted items before they become downloadable", async () => {
    useMediaStore.setState({
      items: [createItem({ id: "sample", name: "sample.png", type: "image" })],
      selectedId: "sample",
    });

    render(<MediaWorkspace />);

    fireEvent.click(screen.getByLabelText("sample.png 선택"));
    expect(screen.getByRole("button", { name: "다운로드" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "1개 변환하기" }));

    await waitFor(() => expect(processImageInBrowser).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "1개 다운로드" })).toBeEnabled());
  });

  it("updates the uploaded item name from the source queue inline editor", () => {
    useMediaStore.setState({
      items: [createItem({ id: "sample", name: "sample.png", type: "image" })],
      selectedId: "sample",
    });

    render(<MediaWorkspace />);

    fireEvent.click(screen.getByRole("button", { name: "sample.png 이름 변경" }));
    const input = screen.getByLabelText("sample.png 새 이름");

    fireEvent.change(input, { target: { value: "renamed-source.png" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(useMediaStore.getState().items[0].name).toBe("renamed-source.png");
    expect(screen.getByRole("button", { name: "renamed-source.png 이름 변경" })).toBeInTheDocument();
    expect(screen.getAllByText("renamed-source.png").length).toBeGreaterThan(1);
  });

  it("downloads a converted item with the renamed source filename", async () => {
    useMediaStore.setState({
      items: [createItem({ id: "sample", name: "sample.png", type: "image", withResult: true })],
      selectedId: "sample",
    });

    render(<MediaWorkspace />);

    fireEvent.click(screen.getByRole("button", { name: "sample.png 이름 변경" }));
    const input = screen.getByLabelText("sample.png 새 이름");

    fireEvent.change(input, { target: { value: "client-delivery.png" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(screen.getByLabelText("client-delivery.png 선택"));
    fireEvent.click(screen.getByRole("button", { name: "1개 다운로드" }));

    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "client-delivery.webp"));
  });

  it("updates a folder group name from the source queue inline editor", () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "folder-a", name: "a.png", relativePath: "Trip/a.png" }),
        createItem({ id: "folder-b", name: "b.png", relativePath: "Trip/b.png" }),
      ],
      selectedId: "folder-a",
    });

    render(<MediaWorkspace />);

    fireEvent.click(screen.getByRole("button", { name: "Trip 폴더 이름 변경" }));
    const input = screen.getByLabelText("Trip 폴더 새 이름");

    fireEvent.change(input, { target: { value: "Holiday" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const [firstItem, secondItem] = useMediaStore.getState().items;

    expect(screen.getByRole("button", { name: "Holiday 폴더 이름 변경" })).toBeInTheDocument();
    expect(getFileRelativePath(firstItem.file)).toBe("Holiday/a.png");
    expect(getFileRelativePath(secondItem.file)).toBe("Holiday/b.png");
  });

  it("uses folder group deletion and keeps items outside the group", () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "folder-a", name: "a.png", relativePath: "Trip/a.png" }),
        createItem({ id: "folder-b", name: "b.png", relativePath: "Trip/b.png" }),
        createItem({ id: "loose", name: "loose.png" }),
      ],
      selectedId: "folder-a",
    });

    render(<MediaWorkspace />);

    expect(screen.queryByRole("button", { name: "Delete selected folder" })).not.toBeInTheDocument();

    // 그룹 삭제도 확인 다이얼로그를 거칩니다.
    fireEvent.click(screen.getByRole("button", { name: "Trip 그룹 삭제" }));
    expect(useMediaStore.getState().items).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "그룹 삭제" }));
    expect(useMediaStore.getState().items.map((item) => item.id)).toEqual(["loose"]);
  });

  it("그룹 삭제 확인창에서 취소하면 항목이 남아 있어야 한다", () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "folder-a", name: "a.png", relativePath: "Trip/a.png" }),
        createItem({ id: "loose", name: "loose.png" }),
      ],
      selectedId: "folder-a",
    });

    render(<MediaWorkspace />);

    fireEvent.click(screen.getByRole("button", { name: "Trip 그룹 삭제" }));
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("이 그룹을 삭제할까요?");

    fireEvent.click(screen.getByRole("button", { name: "취소" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(useMediaStore.getState().items).toHaveLength(2);
  });

  it("keeps unsupported files in the source queue and scrolls to them from the warning", async () => {
    const unsupportedFile = new File(["pdf"], "notes.pdf", { type: "application/pdf" });

    render(<MediaWorkspace />);

    fireEvent.change(screen.getByLabelText("파일 추가"), {
      target: { files: [unsupportedFile] },
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "notes.pdf 위치로 이동" })).toBeInTheDocument());

    const [item] = useMediaStore.getState().items;

    expect(item.name).toBe("notes.pdf");
    expect(item.status).toBe("failed");
    expect(item.error?.code).toBe("unsupported_file_type");
    expect(screen.getByTestId(`media-row-${item.id}`)).toHaveTextContent(item.error!.message);

    fireEvent.click(screen.getByRole("button", { name: "notes.pdf 위치로 이동" }));

    expect(useMediaStore.getState().selectedId).toBe(item.id);
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
  });

  it("오류 안내를 누르면 접힌 폴더를 펼쳐 그 파일을 보여줘야 한다", async () => {
    const file = new File(["pdf"], "notes.pdf", { type: "application/pdf" });
    Object.defineProperty(file, "webkitRelativePath", { configurable: true, value: "Trip/Day1/notes.pdf" });

    render(<MediaWorkspace />);
    fireEvent.change(screen.getByLabelText("파일 추가"), { target: { files: [file] } });
    const link = await screen.findByRole("button", { name: "notes.pdf 위치로 이동" });
    const [item] = useMediaStore.getState().items;
    // 하위 폴더를 직접 접으면 그 안의 폴더 이름까지 숨습니다.
    fireEvent.click(screen.getByRole("button", { name: "Trip/Day1 하위 폴더 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "Trip/Day1 하위 폴더 접기" }));
    expect(screen.queryByTestId(`media-row-${item.id}`)).not.toBeInTheDocument();
    vi.mocked(HTMLElement.prototype.scrollIntoView).mockClear();

    fireEvent.click(link);

    expect(screen.getByTestId(`media-row-${item.id}`)).toBeInTheDocument();
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledOnce();
  });

  it("모바일에서는 실행 바를 화면 아래에 고정하고 목록은 페이지와 함께 스크롤해야 한다", () => {
    useMediaStore.setState({ items: [createItem({ id: "sample", name: "sample.png" })], selectedId: "sample" });
    render(<MediaWorkspace />);

    expect(screen.getByTestId("download-panel")).toHaveClass("fixed", "bottom-0", "md:static");
    // 목록 안쪽 스크롤은 두 칸 배치가 되는 태블릿부터만 생긴다.
    expect(screen.getByTestId("source-queue-card")).toHaveClass("md:min-h-0", "md:flex-1", "md:overflow-hidden");
    expect(screen.getByTestId("source-queue-card")).not.toHaveClass("overflow-hidden");
  });

  it("화살표 키로 파일 목록 너비를 조절하고 저장해야 한다", () => {
    render(<MediaWorkspace />);
    const handle = screen.getByRole("separator", { name: "파일 목록 너비 조절" });

    expect(handle).toHaveAttribute("aria-valuenow", "640");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });

    expect(handle).toHaveAttribute("aria-valuenow", "624");
    expect(localStorage.getItem("media-convert-left-panel-width")).toBe("624");
  });

  it("서버가 만든 첫 화면에는 목록 너비를 못 박지 않아, 저장된 너비가 처음부터 보여야 한다", () => {
    // 못 박으면 첫 화면은 늘 기본 너비로 그려졌다가 저장된 너비로 움직입니다.
    expect(renderToString(<MediaWorkspace />)).not.toMatch(/--source-panel-width:\s*\d/);
  });

  it("줄어든 용량은 아직 변환하지 않은 파일을 빼고 계산해야 한다", () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "a", name: "a.png", size: 1024, withResult: true }),
        createItem({ id: "b", name: "b.png", size: 9216 }),
      ],
      selectedId: "a",
    });

    render(<MediaWorkspace />);

    // 1024B → 512B. 전체 원본(10KB)과 비교하면 95%로 부풀려집니다.
    expect(screen.getByTestId("metric-output-total-size")).toHaveTextContent("50.0% 감소");
    expect(screen.getByTestId("metric-converted")).toHaveTextContent("1/2");
  });

  it("uses the archive filename from settings for multi-result downloads", async () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "ready-a", name: "ready-a.png", withResult: true }),
        createItem({ id: "ready-b", name: "ready-b.png", withResult: true }),
      ],
      selectedId: "ready-a",
      archiveName: "",
    });

    render(<MediaWorkspace />);

    fireEvent.click(screen.getByRole("button", { name: "변환 설정" }));
    fireEvent.change(within(screen.getByRole("dialog", { name: "변환 설정" })).getByLabelText("결과 zip 이름"), {
      target: { value: "client delivery" },
    });

    fireEvent.click(screen.getByLabelText("ready-a.png 선택"));
    fireEvent.click(screen.getByLabelText("ready-b.png 선택"));
    fireEvent.click(screen.getByRole("button", { name: "2개 다운로드" }));

    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "client delivery.zip"));
  });
});

describe("MediaWorkspace - 파일 목록의 결과 zip 이름", () => {
  it("이름을 비워 두면 안내 문구로 보이는 기본 이름으로 저장해야 한다", async () => {
    useMediaStore.setState({
      ...useMediaStore.getInitialState(),
      items: [
        createItem({ id: "ready-a", name: "ready-a.png", withResult: true }),
        createItem({ id: "ready-b", name: "ready-b.png", withResult: true }),
      ],
      selectedId: "ready-a",
    });
    render(<MediaWorkspace />);

    const input = within(screen.getByTestId("source-queue-card")).getByLabelText("결과 zip 이름");

    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("placeholder", "converted-media-results");

    fireEvent.click(screen.getByLabelText("ready-a.png 선택"));
    fireEvent.click(screen.getByLabelText("ready-b.png 선택"));
    fireEvent.click(screen.getByRole("button", { name: "2개 다운로드" }));

    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "converted-media-results.zip"));
  });

  it("파일 목록에서 바꾼 이름이 변환 설정과 다운로드에 함께 쓰여야 한다", async () => {
    useMediaStore.setState({
      items: [
        createItem({ id: "ready-a", name: "ready-a.png", withResult: true }),
        createItem({ id: "ready-b", name: "ready-b.png", withResult: true }),
      ],
      selectedId: "ready-a",
      archiveName: "",
    });
    render(<MediaWorkspace />);

    fireEvent.change(within(screen.getByTestId("source-queue-card")).getByLabelText("결과 zip 이름"), {
      target: { value: "client delivery" },
    });
    fireEvent.click(screen.getByRole("button", { name: "변환 설정" }));
    expect(within(screen.getByRole("dialog", { name: "변환 설정" })).getByLabelText("결과 zip 이름")).toHaveValue("client delivery");

    fireEvent.click(screen.getByLabelText("ready-a.png 선택"));
    fireEvent.click(screen.getByLabelText("ready-b.png 선택"));
    fireEvent.click(screen.getByRole("button", { name: "2개 다운로드" }));

    await waitFor(() => expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), "client delivery.zip"));
  });
});

describe("MediaWorkspace - 파일 추가", () => {
  const upload = (...names: string[]) =>
    fireEvent.change(screen.getByLabelText("파일 추가"), {
      target: { files: names.map((name) => new File(["x"], name, { type: "image/png" })) },
    });
  /** jsdom은 이미지를 읽지 않으므로 끝나는 때와 결과를 직접 정합니다. */
  const stubImageLoading = (event: "onload" | "onerror") =>
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 640;
        naturalHeight = 480;
        onload?: () => void;
        onerror?: () => void;

        set src(_value: string) {
          queueMicrotask(() => this[event]?.());
        }
      },
    );

  beforeEach(() => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((file: File) => `blob:${file.name}`) });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    useMediaStore.setState({ items: [], selectedId: undefined });
    vi.mocked(processImageInBrowser).mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("파일 정보를 다 읽기 전에도 고른 파일이 한 번에 모두 나타나야 한다", () => {
    render(<MediaWorkspace />);

    upload("a.png", "b.png", "c.png");

    expect(screen.getByTestId("metric-total")).toHaveTextContent("3");
    expect(screen.getAllByRole("checkbox", { name: /\.png 선택$/ })).toHaveLength(3);
  });

  it("먼저 나타난 파일의 크기 정보가 뒤이어 모두 채워져야 한다", async () => {
    stubImageLoading("onload");
    render(<MediaWorkspace />);

    upload("a.png", "b.png");

    await waitFor(() =>
      expect(useMediaStore.getState().items.map((item) => item.metadata?.width)).toEqual([640, 640]),
    );
  });

  it("읽을 수 없는 파일은 실패로 표시하고 다음 파일을 이어서 읽어야 한다", async () => {
    stubImageLoading("onerror");
    render(<MediaWorkspace />);

    upload("a.png", "b.png");

    await waitFor(() =>
      expect(useMediaStore.getState().items.map((item) => item.error?.code)).toEqual(["metadata_failed", "metadata_failed"]),
    );
  });

  it("파일 정보를 읽기 전에 변환을 눌러도 정보를 읽어 변환해야 한다", async () => {
    render(<MediaWorkspace />);
    upload("a.png");
    stubImageLoading("onload");

    fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
    fireEvent.click(screen.getByRole("button", { name: "1개 변환하기" }));

    await waitFor(() => expect(useMediaStore.getState().items[0].status).toBe("completed"));
    expect(vi.mocked(processImageInBrowser).mock.calls[0][2]).toMatchObject({ width: 640, height: 480 });
    expect(useMediaStore.getState().items[0].metadata).toMatchObject({ width: 640, height: 480 });
  });
});

describe("MediaWorkspace - 다시 변환", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    vi.mocked(processImageInBrowser).mockClear();
    useMediaStore.setState({
      imageOptions: DEFAULT_IMAGE_OPTIONS,
      items: [createItem({ id: "a", name: "a.png" })],
      selectedId: "a",
    });
  });
  afterEach(() => useMediaStore.setState({ imageOptions: DEFAULT_IMAGE_OPTIONS }));

  const changeFormat = (outputFormat: "png" | "webp") =>
    act(() => useMediaStore.getState().updateImageOptions({ outputFormat }));
  const convertOnce = async () => {
    render(<MediaWorkspace />);
    fireEvent.click(screen.getByLabelText("a.png 선택"));
    fireEvent.click(screen.getByRole("button", { name: "1개 변환하기" }));
    await waitFor(() => expect(screen.getByTestId("status-pill-converted")).toHaveTextContent("완료 1"));
  };

  it("변환한 뒤 형식을 바꾸면 새 형식으로 다시 변환할 수 있어야 한다", async () => {
    await convertOnce();
    expect(screen.getByRole("button", { name: "변환하기" })).toBeDisabled();

    changeFormat("png");
    expect(screen.getByTestId("status-pill-pending")).toHaveTextContent("대기 1");
    // 다시 변환하기 전에도 이전 결과는 받을 수 있어야 합니다.
    expect(screen.getByRole("button", { name: "1개 다운로드" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "1개 변환하기" }));

    await waitFor(() => expect(screen.getByTestId("status-pill-converted")).toHaveTextContent("완료 1"));
    expect(vi.mocked(processImageInBrowser).mock.calls.map(([, options]) => options.outputFormat)).toEqual(["webp", "png"]);
    expect(screen.getByRole("button", { name: "변환하기" })).toBeDisabled();
  });

  it("바꾼 설정을 되돌리면 이미 있는 결과를 다시 변환하지 않아야 한다", async () => {
    await convertOnce();
    changeFormat("png");
    changeFormat("webp");

    expect(screen.getByRole("button", { name: "변환하기" })).toBeDisabled();
    expect(screen.getByTestId("status-pill-converted")).toHaveTextContent("완료 1");
  });

  it("다시 변환하다 실패하면 이전 결과는 남기고 실패를 알려야 한다", async () => {
    await convertOnce();
    changeFormat("png");
    vi.mocked(processImageInBrowser).mockRejectedValueOnce(new Error("encode"));
    fireEvent.click(screen.getByRole("button", { name: "1개 변환하기" }));

    await waitFor(() => expect(screen.getByTestId("status-pill-failed")).toHaveTextContent("실패 1"));
    expect(screen.getByTestId("media-status-a")).toHaveTextContent("이미지 변환에 실패했습니다.");
    expect(screen.getByRole("button", { name: "1개 다운로드" })).toBeEnabled();

    // 원래 형식으로 되돌려도 실패한 파일은 다시 시도할 수 있어야 합니다.
    changeFormat("webp");
    expect(screen.getByRole("button", { name: "1개 변환하기" })).toBeEnabled();
  });
});

function createItem({
  id,
  name,
  type = "image",
  size = 1,
  withResult = false,
  relativePath,
}: {
  id: string;
  name: string;
  type?: "image" | "video";
  size?: number;
  withResult?: boolean;
  relativePath?: string;
}) {
  const file = new File(["x"], name, { type: type === "image" ? "image/png" : "video/mp4" });

  if (relativePath) {
    Object.defineProperty(file, "webkitRelativePath", {
      configurable: true,
      value: relativePath,
    });
  }

  return {
    id,
    file,
    type,
    name,
    size,
    mimeType: type === "image" ? "image/png" : "video/mp4",
    objectUrl: `blob:${id}`,
    metadata:
      type === "image"
        ? {
            width: 100,
            height: 80,
            format: "png",
            hasAlpha: true,
          }
        : {
            width: 1920,
            height: 1080,
            duration: 10,
            fps: 30,
            hasAudio: true,
          },
    status: withResult ? "completed" : "idle",
    progress: withResult ? 100 : 25,
    result: withResult
      ? {
          blob: new Blob(["converted"], { type: type === "image" ? "image/webp" : "video/webm" }),
          objectUrl: `blob:${id}-result`,
          outputName: `${id}.${type === "image" ? "webp" : "webm"}`,
          size: 512,
          mimeType: type === "image" ? "image/webp" : "video/webm",
        }
      : undefined,
    warnings: [],
  } as UploadedMedia;
}

describe("MediaWorkspace - 미지원 파일 집계", () => {
  it("지원하지 않는 파일은 Images 집계에서 제외해야 한다", () => {
    // 미지원 파일은 확장자를 못 읽어 type이 image로 채워집니다(getFallbackMediaType).
    useMediaStore.setState({
      items: [
        {
          id: "ok",
          file: new File(["x"], "photo.png", { type: "image/png" }),
          type: "image",
          name: "photo.png",
          size: 10,
          mimeType: "image/png",
          objectUrl: "blob:ok",
          metadata: { width: 10, height: 10, format: "PNG" },
          status: "idle",
          progress: 0,
          warnings: [],
        },
        {
          id: "bad",
          file: new File(["x"], "notes.txt", { type: "text/plain" }),
          type: "image",
          name: "notes.txt",
          size: 5,
          mimeType: "text/plain",
          objectUrl: "",
          status: "failed",
          progress: 0,
          warnings: [],
          error: { code: "unsupported_file_type", message: "지원하지 않는 파일 형식입니다." },
        },
      ] as UploadedMedia[],
      selectedId: "ok",
    });

    render(<MediaWorkspace />);

    expect(screen.getByTestId("metric-images")).toHaveTextContent("1");
    expect(screen.getByTestId("metric-total")).toHaveTextContent("2");
  });
});

describe("MediaWorkspace - 작업자 링크", () => {
  it("담아 둔 목록을 떠나지 않도록 작업자의 GitHub를 새 탭으로 열어야 한다", () => {
    render(<MediaWorkspace />);
    // 제목 옆 링크와 고양이입니다. 고양이는 전에 사용법을 여는 버튼이었습니다.
    const links = screen.getAllByRole("link", { name: /^@hjkimw/ });

    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "https://github.com/hjkimw");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(screen.queryByRole("button", { name: /고양이/ })).not.toBeInTheDocument();
  });
});

describe("MediaWorkspace - 선택 삭제", () => {
  beforeEach(() => {
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    useMediaStore.setState({
      items: ["a", "b", "c"].map((id) => createItem({ id, name: `${id}.png` })),
      selectedId: "a",
    });
  });

  function requestRemoval(...names: string[]) {
    names.forEach((name) => fireEvent.click(screen.getByRole("checkbox", { name: `${name} 선택` })));
    fireEvent.click(screen.getByRole("button", { name: "선택 삭제" }));
  }

  it("확인하면 체크된 항목만 삭제해야 한다", () => {
    render(<MediaWorkspace />);
    requestRemoval("a.png", "c.png");

    expect(useMediaStore.getState().items).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "2개 삭제" }));

    expect(useMediaStore.getState().items.map((item) => item.id)).toEqual(["b"]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "선택 삭제" })).toBeDisabled();
  });

  it("취소하면 항목과 체크 상태를 유지해야 한다", () => {
    render(<MediaWorkspace />);
    requestRemoval("a.png");
    fireEvent.click(screen.getByRole("button", { name: "취소" }));

    expect(useMediaStore.getState().items).toHaveLength(3);
    expect(screen.getByRole("checkbox", { name: "a.png 선택" })).toBeChecked();
  });

  it("전체 선택 후 선택 삭제하면 큐를 비워야 한다", () => {
    render(<MediaWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
    requestRemoval();
    fireEvent.click(screen.getByRole("button", { name: "3개 삭제" }));

    expect(useMediaStore.getState().items).toHaveLength(0);
  });

  it("전체 삭제는 체크하지 않아도 확인을 거쳐 목록을 비워야 한다", () => {
    render(<MediaWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "전체 삭제" }));

    expect(useMediaStore.getState().items).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "3개 삭제" }));

    expect(useMediaStore.getState().items).toHaveLength(0);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("전체 삭제를 취소하면 목록을 그대로 두어야 한다", () => {
    render(<MediaWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "전체 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "취소" }));

    expect(useMediaStore.getState().items).toHaveLength(3);
  });

  it("변환 중인 항목이 있으면 전체 삭제를 누를 수 없어야 한다", () => {
    useMediaStore.setState(({ items }) => ({
      items: items.map((item) => (item.id === "b" ? { ...item, status: "processing" as const } : item)),
    }));
    render(<MediaWorkspace />);

    expect(screen.getByRole("button", { name: "전체 삭제" })).toBeDisabled();
  });

  it("미지원 파일을 삭제하면 업로드 오류 안내도 사라져야 한다", async () => {
    render(<MediaWorkspace />);
    fireEvent.change(screen.getByLabelText("파일 추가"), {
      target: { files: [new File(["x"], "notes.pdf", { type: "application/pdf" })] },
    });
    await screen.findByRole("button", { name: "notes.pdf 위치로 이동" });

    requestRemoval("notes.pdf");
    fireEvent.click(screen.getByRole("button", { name: "1개 삭제" }));

    expect(screen.queryByRole("button", { name: "notes.pdf 위치로 이동" })).not.toBeInTheDocument();
  });
});

describe("MediaWorkspace - 최초 접속 안내", () => {
  beforeEach(() => {
    document.cookie = buildOnboardingCookie(0);
    useMediaStore.setState({ items: [], selectedId: undefined });
  });

  it("숨김 쿠키가 없으면 최초 접속 안내가 떠야 한다", async () => {
    render(<MediaWorkspace />);

    expect(await screen.findByTestId("onboarding-guide")).toBeInTheDocument();
  });

  it("7일간 보지 않기를 선택하면 다음 방문에는 뜨지 않아야 한다", async () => {
    const first = render(<MediaWorkspace />);

    fireEvent.click(await screen.findByLabelText("7일간 보지 않기"));
    fireEvent.click(screen.getByRole("button", { name: "시작하기" }));
    first.unmount();

    render(<MediaWorkspace />);

    await waitFor(() => expect(screen.queryByTestId("onboarding-guide")).not.toBeInTheDocument());
  });

  it("헤더의 사용법 버튼으로 안내를 다시 열 수 있어야 한다", async () => {
    document.cookie = buildOnboardingCookie();

    render(<MediaWorkspace />);

    await waitFor(() => expect(screen.queryByTestId("onboarding-guide")).not.toBeInTheDocument());

    fireEvent.click(screen.getAllByLabelText("사용법 보기")[0]);

    expect(screen.getByTestId("onboarding-guide")).toBeInTheDocument();
  });
});

describe("MediaWorkspace - 모바일 미리보기", () => {
  function mockViewport(isMobile: boolean) {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: isMobile && query.includes("max-width: 767px"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  }

  beforeEach(() => {
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    document.cookie = buildOnboardingCookie();
    useMediaStore.setState({
      items: ["a", "b"].map((id) => createItem({ id, name: `${id}.png` })),
      selectedId: "b",
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("파일을 누르면 미리보기 시트가 열리고 닫으면 누른 곳으로 돌아가야 한다", () => {
    mockViewport(true);
    render(<MediaWorkspace />);
    expect(screen.queryByRole("dialog", { name: "미리보기" })).not.toBeInTheDocument();

    const openButton = screen.getByRole("button", { name: "a.png 미리보기" });
    openButton.focus();
    fireEvent.click(openButton);

    expect(screen.getByRole("dialog", { name: "미리보기" })).toHaveTextContent("a.png");
    expect(screen.getByRole("button", { name: "미리보기 닫기" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "미리보기" })).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
  });

  it("하단에 선택한 파일의 정보를 보여주고 누르면 미리보기를 열어야 한다", () => {
    mockViewport(true);
    render(<MediaWorkspace />);
    const quickPreview = within(screen.getByTestId("download-panel")).getByRole("button", { name: /미리보기 열기/ });

    expect(quickPreview).toHaveTextContent("b.png");

    fireEvent.click(quickPreview);

    expect(screen.getByRole("dialog", { name: "미리보기" })).toHaveTextContent("b.png");
  });

  it("넓은 화면에는 미리보기가 이미 있으므로 하단 정보를 두지 않아야 한다", () => {
    mockViewport(false);
    render(<MediaWorkspace />);

    expect(screen.queryByRole("button", { name: /미리보기 열기/ })).not.toBeInTheDocument();
  });

  it("형식을 바꾸면 변환 설정 창과 미리보기의 값이 함께 바뀌어야 한다", () => {
    mockViewport(false);
    render(<MediaWorkspace />);
    expect(screen.getByLabelText("변환 형식")).toHaveValue("webp");

    fireEvent.change(screen.getByLabelText("이미지 형식"), { target: { value: "png" } });

    expect(screen.getByLabelText("변환 형식")).toHaveValue("png");
    expect(screen.getByTestId("settings-summary")).toHaveTextContent("무손실");

    fireEvent.change(screen.getByLabelText("변환 형식"), { target: { value: "avif" } });

    expect(screen.getByLabelText("이미지 형식")).toHaveValue("avif");
    expect(screen.getByLabelText("변환 품질")).toHaveValue(60);
    expect(screen.getByText(/^AVIF 기본 품질 60\./)).toBeInTheDocument();
  });

  it("태블릿과 데스크톱에서는 시트 없이 옆 칸에서 바로 보여야 한다", () => {
    mockViewport(false);
    render(<MediaWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: "a.png 미리보기" }));

    expect(useMediaStore.getState().selectedId).toBe("a");
    expect(screen.queryByRole("dialog", { name: "미리보기" })).not.toBeInTheDocument();
  });
});
