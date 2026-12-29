import { describe, expect, it } from "vitest";
import {
  LOOSE_MEDIA_GROUP_KEY,
  groupItemsBySubfolder,
  groupMediaByFolder,
  getMediaFolderKey,
  markFilesAsFolderUpload,
} from "./folders";

describe("media folder helpers", () => {
  it("extracts the top-level uploaded folder from relative file paths", () => {
    expect(getMediaFolderKey(createFile("photo.png", "Trip/raw/photo.png"))).toBe("Trip");
    expect(getMediaFolderKey(createFile("loose.png"))).toBeUndefined();
  });

  it("groups folder-uploaded media while preserving queue order", () => {
    const tripA = { id: "trip-a", file: createFile("a.png", "Trip/a.png") };
    const loose = { id: "loose", file: createFile("loose.png") };
    const tripB = { id: "trip-b", file: createFile("b.png", "Trip/nested/b.png") };

    const groups = groupMediaByFolder([tripA, loose, tripB]);

    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ key: "Trip", label: "Trip", isFolder: true });
    expect(groups[0].items.map((item) => item.id)).toEqual(["trip-a", "trip-b"]);
    expect(groups[1]).toMatchObject({ key: LOOSE_MEDIA_GROUP_KEY, label: "개별 파일", isFolder: false });
    expect(groups[1].items.map((item) => item.id)).toEqual(["loose"]);
  });

  it("keeps separately uploaded folders independent even when their folder names match", () => {
    const firstUpload = markFilesAsFolderUpload([createFile("a.png", "Trip/a.png")], { id: "folder-1", label: "Trip" });
    const secondUpload = markFilesAsFolderUpload([createFile("b.png", "Trip/b.png")], { id: "folder-2", label: "Trip" });

    const groups = groupMediaByFolder([
      { id: "first", file: firstUpload[0] },
      { id: "second", file: secondUpload[0] },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups.map((group) => group.key)).toEqual(["folder-1", "folder-2"]);
    expect(groups.map((group) => group.label)).toEqual(["Trip", "Trip"]);
  });
});

describe("groupItemsBySubfolder", () => {
  const toItems = (paths: string[]) => paths.map((path) => ({ file: createFile(path.split("/").pop() ?? path, path) }));
  const summarize = (paths: string[]) =>
    groupItemsBySubfolder(toItems(paths)).map(({ path, items }) => [path, items.map((item) => item.file.name)]);

  it("하위 폴더가 있을 때 폴더별로 나누고 깊은 폴더는 경로로 구분해야 한다", () => {
    expect(summarize(["Trip/Day1/a.png", "Trip/Day2/b.png", "Trip/Day1/c.png", "Trip/Day2/Night/d.png"])).toEqual([
      ["Day1", ["a.png", "c.png"]],
      ["Day2", ["b.png"]],
      ["Day2/Night", ["d.png"]],
    ]);
  });

  it("최상위 폴더 바로 아래 파일은 나중에 추가됐어도 맨 앞에 와야 한다", () => {
    expect(summarize(["Trip/Day1/a.png", "Trip/cover.png"])).toEqual([
      ["", ["cover.png"]],
      ["Day1", ["a.png"]],
    ]);
  });

  it("추가된 순서와 관계없이 하위 폴더를 이름순으로 정렬해야 한다", () => {
    const paths = ["Trip/Day10/a.png", "Trip/Day2/Night/b.png", "Trip/Day2/c.png", "Trip/Day1/d.png"];

    expect(summarize(paths).map(([path]) => path)).toEqual(["Day1", "Day2", "Day2/Night", "Day10"]);
  });

  it("이름이 비슷한 폴더가 있어도 안쪽 폴더는 부모 바로 뒤에 와야 한다", () => {
    const paths = ["Trip/a-b/1.png", "Trip/a/c/2.png", "Trip/a/3.png", "Trip/01/4.png", "Trip/1/5.png", "Trip/01/x/6.png"];

    expect(summarize(paths).map(([path]) => path)).toEqual(["01", "01/x", "1", "a", "a/c", "a-b"]);
  });

  it("파일 없이 폴더만 든 중간 폴더도 포함하고 안쪽 파일까지 모아야 한다", () => {
    const subfolders = groupItemsBySubfolder(toItems(["Trip/photos/raw/a.png", "Trip/photos/raw/old/b.png"]));

    expect(subfolders.map(({ path, items, allItems }) => [path, items.length, allItems.length])).toEqual([
      ["photos", 0, 2],
      ["photos/raw", 1, 2],
      ["photos/raw/old", 1, 1],
    ]);
  });

  it("하위 폴더나 상대경로가 없을 때 한 묶음으로 두어야 한다", () => {
    expect(summarize(["Trip/a.png", "Trip/b.png"])).toEqual([["", ["a.png", "b.png"]]]);
    expect(groupItemsBySubfolder([{ file: createFile("loose.png") }])).toMatchObject([{ path: "" }]);
    expect(groupItemsBySubfolder([])).toEqual([]);
  });
});

function createFile(name: string, relativePath?: string) {
  const file = new File(["x"], name, { type: "image/png" });

  if (relativePath) {
    Object.defineProperty(file, "webkitRelativePath", {
      configurable: true,
      value: relativePath,
    });
  }

  return file;
}
