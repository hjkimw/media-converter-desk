import type { JSX, SVGProps } from "react";

/*
 * 이 앱 전용 아이콘. 24px 격자에 두 가지 방식으로만 그립니다.
 * - 사물(폴더·파일·휴지통): 꽉 찬 면(SOLID)에 옅은 면(TINT)을 겹칩니다.
 * - 동작(화살표·더하기·체크): 굵고 끝이 둥근 선입니다.
 * 색은 모두 글자색을 따르고, 상태 아이콘의 속 그림만 카드 색으로 파냅니다.
 */
const SOLID = { fill: "currentColor", stroke: "none" };
const TINT = { ...SOLID, opacity: 0.38 };
const CUT = "stroke-card";

export type IconProps = SVGProps<SVGSVGElement>;
export type IconComponent = (props: IconProps) => JSX.Element;

/** 뜻은 항상 옆의 글자나 버튼 이름이 전하므로, 아이콘은 스크린 리더에서 숨깁니다. */
function Icon(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.25"
      viewBox="0 0 24 24"
      width="24"
      {...props}
    />
  );
}

/* ---------- 동작 ---------- */

export const CheckIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m5 12.5 4.6 4.5L19 7.5" />
  </Icon>
);

export const PlusIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M12 5.5v13M5.5 12h13" />
  </Icon>
);

export const MinusIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M5.5 12h13" />
  </Icon>
);

export const CloseIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m6.5 6.5 11 11m0-11-11 11" />
  </Icon>
);

/** 원본에서 결과로 이어진다는 뜻. 펼치기와 헷갈리지 않게 꼬리를 답니다. */
export const ArrowRightIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M5 12h13.5m-5.5-6 6 6-6 6" />
  </Icon>
);

export const ChevronRightIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m9.5 6 6 6-6 6" />
  </Icon>
);

export const ChevronDownIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m6 9.5 6 6 6-6" />
  </Icon>
);

export const DoubleChevronLeftIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m11.5 6.5-5.5 5.5 5.5 5.5M18 6.5 12.5 12l5.5 5.5" />
  </Icon>
);

export const DoubleChevronRightIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m6 6.5 5.5 5.5L6 17.5M12.5 6.5 18 12l-5.5 5.5" />
  </Icon>
);

/** 위아래에서 가운데로 모이는 화살표: 모두 접기 */
export const CollapseIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="m7 4.5 5 4.5 5-4.5M7 19.5l5-4.5 5 4.5" />
  </Icon>
);

/** 가운데에서 위아래로 벌어지는 화살표: 모두 펼치기 */
export const ExpandIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M7 9l5-4.5L17 9M7 15l5 4.5 5-4.5" />
  </Icon>
);

export const DownloadIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M12 4v10.5m-4.5-4.3 4.5 4.3 4.5-4.3M5 19.5h14" />
  </Icon>
);

/** 서로 반대로 가는 두 화살표: 다른 형식으로 바꾸기 */
export const ConvertIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M4.5 8.5h15l-4.3-4M19.5 15.5h-15l4.3 4" />
  </Icon>
);

export const FitScreenIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M4.5 9V7A2.5 2.5 0 0 1 7 4.5h2m6 0h2A2.5 2.5 0 0 1 19.5 7v2m0 6v2a2.5 2.5 0 0 1-2.5 2.5h-2m-6 0H7A2.5 2.5 0 0 1 4.5 17v-2" />
  </Icon>
);

export const LinkIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M9.5 7.5h-2a4.5 4.5 0 0 0 0 9h2m5-9h2a4.5 4.5 0 0 1 0 9h-2M8.5 12h7" />
  </Icon>
);

/** 연결 아이콘에서 가운데 고리만 뺀 모양이라, 켜고 끌 때 무엇이 달라졌는지 보입니다. */
export const UnlinkIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M9 7.5H7.5a4.5 4.5 0 0 0 0 9H9m6-9h1.5a4.5 4.5 0 0 1 0 9H15" />
  </Icon>
);

export const SpinnerIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" opacity="0.3" r="8" />
    <path d="M12 4a8 8 0 0 1 8 8" />
  </Icon>
);

export const GripIcon: IconComponent = (props) => (
  <Icon {...props}>
    {[6, 12, 18].flatMap((y) => [9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" {...SOLID} />))}
  </Icon>
);

/* ---------- 사물 ---------- */

const CARD_SHAPE = { height: 17, rx: 5, width: 18, x: 3, y: 3.5 };
const FILE_BODY = "M5 6a3 3 0 0 1 3-3h4.5v4.5a2.5 2.5 0 0 0 2.5 2.5h4v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6Z";
const FOLDER_SHAPE =
  "M3 7.5A2.5 2.5 0 0 1 5.5 5h3.3c.7 0 1.4.3 1.9.8l1.2 1.4h6.6A2.5 2.5 0 0 1 21 9.7v6.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9Z";

export const FolderIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d={FOLDER_SHAPE} {...TINT} />
    <path d="M3 12a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5V12Z" {...SOLID} />
  </Icon>
);

export const FolderPlusIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d={FOLDER_SHAPE} {...TINT} />
    <path d="M12 8.8v7.6M8.2 12.6h7.6" />
  </Icon>
);

export const FileIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d={FILE_BODY} {...SOLID} />
    <path d="M14 3.4 18.6 8H15a1 1 0 0 1-1-1V3.4Z" {...TINT} />
  </Icon>
);

export const FilePlusIcon: IconComponent = (props) => (
  <Icon {...props}>
    {/* 옅은 면은 진한 버튼 위에서 배경에 묻히므로, 접힌 모서리까지 채워야 종이가 잘려 보이지 않습니다. */}
    <path
      d="M5 6a3 3 0 0 1 3-3h5.6a2 2 0 0 1 1.4.6l3.4 3.4a2 2 0 0 1 .6 1.4V18a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6Z"
      {...TINT}
    />
    <path d="M13.2 3v3.8a2 2 0 0 0 2 2H19a2 2 0 0 0-.6-1.4L14.6 3.6A2 2 0 0 0 13.2 3Z" {...SOLID} />
    <path d="M12 11v6.8M8.6 14.4h6.8" />
  </Icon>
);

/** 겹친 두 장: 폴더 없이 하나씩 추가한 파일 */
export const FilesIcon: IconComponent = (props) => (
  <Icon {...props}>
    <rect height="13" rx="3.5" width="13" x="8" y="3" {...TINT} />
    <rect height="13" rx="3.5" width="13" x="3" y="8" {...SOLID} />
  </Icon>
);

export const ImageIcon: IconComponent = (props) => (
  <Icon {...props}>
    <rect {...CARD_SHAPE} {...TINT} />
    <circle cx="15.8" cy="8.6" r="1.8" {...SOLID} />
    <path d="m6.5 16.3 3.3-4.2 2.8 3.3 1.5-1.5 2.4 2.4h-10Z" fill="currentColor" strokeWidth="1.5" />
  </Icon>
);

export const VideoIcon: IconComponent = (props) => (
  <Icon {...props}>
    <rect {...CARD_SHAPE} {...TINT} />
    <path d="M10.3 9.2v5.6l4.4-2.8-4.4-2.8Z" fill="currentColor" strokeWidth="1.5" />
  </Icon>
);

export const PlayIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M9 7v10l8-5-8-5Z" fill="currentColor" />
  </Icon>
);

export const TrashIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M4.5 6.5h15M9.5 6V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1" />
    <path d="M6 9.5h12l-.6 8.8a2.8 2.8 0 0 1-2.8 2.6H9.4a2.8 2.8 0 0 1-2.8-2.6L6 9.5Z" {...SOLID} />
  </Icon>
);

export const PencilIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M13.6 6.2 17.8 10.4 9 19.2l-4 1a1 1 0 0 1-1.2-1.2l1-4 8.8-8.8Z" {...SOLID} />
    <path d="m14.8 5 .9-.9a2.4 2.4 0 0 1 3.4 0l.8.8a2.4 2.4 0 0 1 0 3.4l-.9.9L14.8 5Z" {...TINT} />
  </Icon>
);

/** 톱니바퀴 대신 슬라이더: 품질과 크기를 조절하는 설정이라서입니다. */
export const SettingsIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M4 8h16M4 16h16" opacity="0.38" />
    <circle cx="15.5" cy="8" r="3.4" {...SOLID} />
    <circle cx="8.5" cy="16" r="3.4" {...SOLID} />
  </Icon>
);

/** 지금 적용된 설정값의 표시. 설정을 여는 버튼은 슬라이더(SettingsIcon)입니다. */
export const GearIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="3" {...TINT} />
    <circle cx="12" cy="12" r="5" strokeWidth="4" />
    <path
      d="M12 5.5V4.2m0 15.6v-1.3M5.5 12H4.2m15.6 0h-1.3M7.4 7.4l-.9-.9m11 11-.9-.9m0-9.2.9-.9m-11 11 .9-.9"
      strokeWidth="3.4"
    />
  </Icon>
);

export const SunIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="4.6" {...SOLID} />
    <path d="M12 3v.8m0 16.4v.8M3 12h.8m16.4 0h.8M5.6 5.6l.6.6m11.6 11.6.6.6m0-12.8-.6.6M6.2 17.8l-.6.6" />
  </Icon>
);

export const MoonIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M20.4 14.3A8.8 8.8 0 1 1 9.7 3.6c.7-.2 1.2.5 1 1.1a7 7 0 0 0 8.6 8.6c.6-.2 1.3.3 1.1 1Z" {...SOLID} />
  </Icon>
);

/** 다른 아이콘과 달리 GitHub의 공식 마크입니다. 모양을 바꾸면 알아볼 수 없어 그대로 씁니다. */
export const GitHubIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path
      d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
      {...SOLID}
    />
  </Icon>
);

export const HelpIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9.5" {...TINT} />
    <path d="M9.4 9.7a2.6 2.6 0 1 1 3.9 2.2c-.9.5-1.3 1-1.3 1.8" />
    <circle cx="12" cy="17" r="1.3" {...SOLID} />
  </Icon>
);

export const MagnifierIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="10.5" cy="10.5" r="6.75" {...TINT} />
    <circle cx="10.5" cy="10.5" r="6.75" />
    <path d="m15.6 15.6 4.9 4.9" strokeWidth="2.75" />
  </Icon>
);

/* ---------- 선택과 상태 ---------- */

export const SelectAllIcon: IconComponent = (props) => (
  <Icon {...props}>
    <rect height="18" rx="5.5" width="18" x="3" y="3" {...SOLID} />
    <path className={CUT} d="m8 12.3 2.8 2.7 5.2-5.5" />
  </Icon>
);

/** 겹친 상자에 X: 고른 것만이 아니라 목록을 통째로 비웁니다. */
export const RemoveAllIcon: IconComponent = (props) => (
  <Icon {...props}>
    <rect height="13" rx="3.5" width="13" x="8" y="3" {...TINT} />
    <rect height="13" rx="3.5" width="13" x="3" y="8" {...SOLID} />
    <path className={CUT} d="m7.4 12.4 4.2 4.2m0-4.2-4.2 4.2" strokeWidth="2" />
  </Icon>
);

/** 빈 상자는 '아직 선택 안 됨'으로, 빼기 표시는 '일부만 선택됨'으로 읽혀 X로 선택을 푼다는 뜻을 전합니다. */
export const SelectNoneIcon: IconComponent = (props) => (
  <Icon {...props}>
    <rect height="18" rx="5.5" width="18" x="3" y="3" {...TINT} />
    <path d="m8.6 8.6 6.8 6.8m0-6.8-6.8 6.8" />
  </Icon>
);

export const CheckCircleIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9.5" {...SOLID} />
    <path className={CUT} d="m7.8 12.3 2.9 2.8 5.5-5.8" />
  </Icon>
);

export const ErrorCircleIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9.5" {...SOLID} />
    <path className={CUT} d="M12 7.3v5.4m0 3.8v.1" strokeWidth="2.6" />
  </Icon>
);

export const ClockIcon: IconComponent = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9.5" {...SOLID} />
    <path className={CUT} d="M12 7.2V12l3 2" />
  </Icon>
);

export const WarningIcon: IconComponent = (props) => (
  <Icon {...props}>
    <path d="M12 4.8 20 18.7H4L12 4.8Z" fill="currentColor" strokeWidth="3.2" />
    <path className={CUT} d="M12 9.3v4.2m0 3.3v.1" />
  </Icon>
);
