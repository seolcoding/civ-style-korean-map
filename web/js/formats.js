// Picture sizes for "이미지 저장" (share.js) and the city card (sharecard.js). They sit apart from those modules so the
// menus and the panel can list them before the drawing code is fetched (it is loaded on first use).
export const SHARE_FORMATS = {
  "4:5": { w: 1080, h: 1350, ref: 430, label: "4:5 인스타 피드" },
  "9:16": { w: 1080, h: 1920, ref: 430, label: "9:16 스토리·릴스" },
  "16:9": { w: 1600, h: 900, ref: 960, label: "16:9 트위터·카톡" },
};
export const CARD_FORMATS = { "9:16": { w: 1080, h: 1920, label: "9:16 스토리" }, "4:5": { w: 1080, h: 1350, label: "4:5 피드" } };
