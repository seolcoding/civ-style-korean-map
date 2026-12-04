// 카카오톡 공유 (피드 카드): the Kakao JavaScript SDK, loaded only when site.json has kakao_js_key and only when the
// button is pressed. The key is the app's "JavaScript 키" (public by design: it only works on the domains registered
// under 플랫폼 > Web in Kakao Developers). Without a key the menu item is not shown; the share sheet / link copy stays.
export const KAKAO_SDK = { src: "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js", integrity: "sha384-DKYJZ8NLiK8MN4/C5P2dtSmLQ4KwPaoqAfyA/DfmEc1VDxu4yyC7wy6K1Hs90nka" };
let loading = null;
export function kakaoReady(key) {
  return (loading ||= new Promise((ok, fail) => {
    if (window.Kakao) return ok(window.Kakao);
    const s = document.createElement("script");
    s.src = KAKAO_SDK.src; s.integrity = KAKAO_SDK.integrity; s.crossOrigin = "anonymous";
    s.onload = () => (window.Kakao ? ok(window.Kakao) : fail(new Error("Kakao SDK missing")));
    s.onerror = () => { loading = null; fail(new Error("Kakao SDK did not load")); };
    document.head.append(s);
  }).then((K) => { if (!K.isInitialized()) K.init(key); return K; }));
}

// the feed card: title, one line, the view's preview image (the city's or the scene's card, else the site card) and
// one button back to the same view
export function feedPayload({ title, description, imageUrl, url, button = "지도에서 보기" }) {
  const link = { mobileWebUrl: url, webUrl: url };
  return { objectType: "feed", content: { title, description, imageUrl, imageWidth: 1200, imageHeight: 630, link }, buttons: [{ title: button, link }] };
}

export async function sendKakao(key, card) {
  const K = await kakaoReady(key);
  K.Share.sendDefault(feedPayload(card));
}
