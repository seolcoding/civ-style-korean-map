// What a 국가지정 국가유산 is, drawn as one of 26 pictograms (glyphs.js, on the brown 관광지 plate in roadsigns.js).
// The answer comes first from 국가유산청's own 분류 (data/layers.json sites[].cls, from the open API detail call in
// scripts/heritage.py: 종교신앙>불교>탑, 무덤>왕실무덤>조선시대, 불교조각>금속조>불상 …). Where the official class
// says what the thing is, that decides. 명승 and 천연기념물 are classed by why they matter (자연경관, 분포학, 민속 …)
// rather than what they are, so for those, and for the few sites with no class, the name decides (…폭포, …동굴,
// …은행나무), with a default per class. A short list of famous names that the class would draw wrongly comes first.

// R(pattern, type, bare): a bare rule reads the name without its leading place word (see bare() below)
const R = (re, type, b = false) => [re, type, b];

// type → [label, glyph]
export const HERITAGE_TYPES = {
  pagoda: ["탑", "h-pagoda"], lantern: ["석등", "h-lantern"], buddha: ["불상", "h-buddha"], stele: ["비석", "h-stele"],
  artifact: ["공예품", "h-vase"], book: ["전적·서화", "h-book"], fortress: ["성곽", "h-fortress"], tomb: ["고분·왕릉", "h-tomb"],
  palace: ["궁궐·관아", "h-palace"], shrine: ["사당", "hanok"], school: ["서원·향교", "h-school"], house: ["고택·마을", "h-house"], temple: ["사찰", "h-temple"],
  pavilion: ["정자·원림", "h-pavilion"], excavation: ["유적지", "h-dig"], modern: ["근대 건축", "h-modern"],
  waterfall: ["폭포", "h-waterfall"], valley: ["계곡·물", "h-valley"], coast: ["해안·섬", "h-coast"], road: ["옛길", "h-road"],
  mountain: ["산", "mountain-snow"], tree: ["나무·숲", "h-tree"], cave: ["동굴", "h-cave"], animal: ["동물·서식지", "h-bird"],
  rock: ["지질", "h-rock"], fossil: ["화석", "h-fossil"], heritage: ["유산", "hanok"],
};

const BUILT = [
  R(/^(종묘|사직)|종묘|사직단/, "palace"),
  R(/첨성대/, "pagoda"),
  R(/^(청자|백자|분청|토기|도기|금동|은제|금제|청동)\s|주전자|대접|합$|합\s|잔$|장경호|관모|유리|홍패|받침|보당|촛대|명기|(정|매|주|각|편)병|항아리|향로|향완|완$|주자|매병|사리장엄|사리기|사리함|사리감|골호|관식|금관|방울|거울|동경|정문경|동종|범종|대왕신종|종$|금동관|은제|금제|청동|칼$|검$|일괄|거푸집|하회탈|갑옷|인장|어보|귀걸이|목걸이|팔찌|베개|허리띠|띠고리|유물|석련지|연적|요지|가마/, "artifact"),
  R(/탑비|신도비|비각|척화비|순수비|척경비|적성비|고구려비|기념비|갈기비|(?:^|\s)\S*비$|삼전도비/, "stele"),
  R(/석등/, "lantern"),
  R(/탑|승탑|부도|당간/, "pagoda"),
  R(/석굴|불상|불좌상|불입상|좌상|입상|보살|여래|마애|석불|삼존|반가|불감|비상$/, "buddha"),
  R(/릉|능$|왕릉원|고분|총$|묘$|묘·|묘\s|지석묘|고인돌|태실|분묘|방형분/, "tomb", true),
  R(/경$|경\s|론\s|론$|권\s?\d|본$|본\s|본\(|보감|유사|사기|실록|일기|첩$|첩\s|(풍속|산수|인물|화조|군선|전신|제색|원|한|구|하|상)도$|병풍|화첩|서첩|지도|훈민|정운|문집|초상|벽화|불화|탱|그림|녹권|고문서|문서|호적|등록|록$|고신|제서|대장경판|경판(?!전)|목판|어진|권선문|전도$|편$/, "book", true),
  R(/충렬사|충민사|현충사|(?:^|[^조])사당|영당|화령전|경기전|숭의전|숭렬전|선농단|선잠단|참성단|환구단|신단|행단/, "shrine"),
  R(/산성|읍성|성곽|토성|석성|성지$|진성|(?:^|\s)\S*성$|\S*성\s|진$|수영$|병영|봉수|돈대|관방|관문|고루|보루|숭례문|흥인지문|도성/, "fortress", true),
  R(/본관|청사|교회|성당|세관|은행|역사$|정거장|학교|독립문|공사관|영사관|등대|구\s|공원|우체국|총국|의원$|병원/, "modern"),
  R(/서원|향교|성균관|문묘|서당/, "school"),
  R(/궁$|궁\s|궁지|궁궐|궐|행궁|객사|관아|동헌|감영|읍치|임영관|관$/, "palace"),
  R(/사지|절터/, "temple"),
  R(/고택|가옥|종택|생가|고가|댁$|댁\s|마을|민가|재사|정사$/, "house"),
  R(/암각화|유적|패총|주거지|취락|제철|지대|사적지|지$/, "excavation"),
  R(/사지|절터|(?:^|\s)\S+사$|\S+사\s|암$|대웅|극락|전$|각$|원통|팔상|해탈문|교$/, "temple"),
  R(/정$|정\s|원림|루$|누$|대$/, "pavilion"),
];
const SCENIC = [
  R(/폭포|폭$/, "waterfall"),
  R(/옛길|령로|령$|재$|새재|고개|하늘재|비리$/, "road"),
  R(/백록담|산$|봉$|산 일원$|오름$/, "mountain"),
  R(/원림|정$|정\s|정과|루$|루원|누\s|대와|대$|대\s|대\S?\s일원|산방|소쇄원|당$|당\s/, "pavilion"),
  R(/해안|해협|바닷길|섬|도$|도\s|바위|곶|해변|해수욕|포$|해$|만$|죽방렴|선돌|할미|등대|적벽|채석강|해금강|외돌개|구계등/, "coast"),
  R(/계곡|구곡|소$|소\s|연$|연\s|담$|천$|강$|호$|못|저수지|의림지|소깍|검룡소|화적연|협곡|여울|용추|동천|나루|탕$|탕\s|주산지/, "valley"),
  R(/사$|사\s|암\s|암$/, "temple"),
];
const NATURE = [
  R(/화석|공룡|발자국/, "fossil"),
  R(/동굴|굴$|굴\s/, "cave"),
  R(/도래지|서식지|번식지|철새|두루미|고니|황새|백로|왜가리|저어새|장어|어름치|열목어|수달|산양|사향|노루|따오기|새$|곤충|나비|반딧불|황쏘가리|크낙새|느시|원앙|비둘기|팔색조/, "animal"),
  R(/나무|송$|숲|림$|자생지|군락|버들|향수|동백|은행|느티|소나무|백송|반송/, "tree"),
  R(/주상절리|암괴|너덜|사구|사빈|분화구|오름|지형|습곡|절리|해안|콩돌|단층|풍화|돌개|용암|화산|굼부리|바위|암석|지층|퇴적|층$/, "rock"),
];
// official 분류 (bcodeName>mcodeName>scodeName) → type; null hands the site to the name rules below with that default
const C = (re, type, byName = null) => [re, type, byName];
const BY_CLASS = [
  // 유적건조물
  C(/^종교신앙>불교>(탑|당간)/, "pagoda"), C(/^종교신앙>불교>석등/, "lantern"), C(/^종교신앙>불교>(사찰|기타)/, null, "temple"), C(/^종교신앙>불교/, "temple"),
  C(/^종교신앙>(개신교|천주교)/, "modern"), C(/^종교신앙/, "shrine"),
  C(/^정치국방>성|^교통통신>통신>봉수/, "fortress"), C(/^정치국방>궁궐·관아>사우/, "shrine"),
  C(/^정치국방>궁궐·관아/, "palace"), C(/^정치국방>근대/, "modern"), C(/^정치국방>전적지/, "excavation"),
  C(/^무덤/, "tomb"), C(/^교육문화>교육기관/, "school"), C(/^교육문화>근대|^교통통신>근대|^산업생산>근대/, "modern"),
  C(/^교통통신/, "road"), C(/^산업생산>요업/, "artifact"), C(/^산업생산>농업/, "valley"),
  C(/^주거생활>조경건축/, "pavilion"), C(/^주거생활>주거건축>(가옥|주거시설)/, "house"),
  C(/^인물사건>인물기념>(사우|순절지)/, null, "shrine"), C(/^인물사건>역사사건/, null, "excavation"), C(/^인물사건>인물기념/, "house"), C(/^인물사건>근대/, "modern"),
  C(/^산업생산|^유물산포지|^주거생활|^인물사건/, "excavation"),
  // 유물
  C(/^불교조각/, "buddha"), C(/^(불교|일반)회화/, "book"), C(/암각화$/, "excavation"), C(/^일반조각>암벽조각/, "stele"),
  C(/^(불교공예|생활공예|기타종교공예|과학기술|일반조각)/, "artifact"),
  // 기록유산
  C(/^서각류>금석각류/, "stele"), C(/^(서각류|전적류|문서류|서간류)/, "book"),
  // 자연유산: by name, with a default for the class
  C(/천연동굴$/, "cave"), C(/고생물$/, "fossil"), C(/지질지형$|자연현상$|지형지질경관$/, null, "rock"),
  C(/^명승>(자연경관|문화경관)/, null, "mountain"), C(/^명승/, null, "pavilion"),
  C(/^천연보호구역/, null, "coast"), C(/^천연기념물/, null, "tree"),
];
// famous names whose class would draw them as something they are not
const FAMOUS = [R(/첨성대/, "pagoda"), R(/석굴암|석굴$/, "buddha"), R(/^종묘/, "palace"), R(/^울주 반구천/, "valley")];
const DEFAULT = { 국보: "heritage", 보물: "heritage", 사적: "excavation", 명승: "mountain", 천연기념물: "tree", 국가민속문화유산: "house" };

// the region word that starts most names (경주, 화성, 강릉 …), dropped for the tomb and fortress rules so that 강릉's 릉
// or 장성's 성 does not decide
const bare = (name) => name.replace(/^[가-힣]{2}\s(?=\S)/, "");

export function heritageType(kind, name, cls = "") {
  const byName = (rules, fallback) => {
    const n = bare(name);
    for (const [re, t, b] of rules) if (re.test(b ? n : name)) return t;
    return fallback;
  };
  for (const [re, t] of FAMOUS) if (re.test(name)) return t;
  const rules = kind === "명승" ? SCENIC : kind === "천연기념물" ? NATURE : BUILT;
  if (cls) for (const [re, t, dflt] of BY_CLASS) if (re.test(cls)) return t || byName(rules, dflt);
  return byName(rules, DEFAULT[kind] || "heritage");
}
// [type, label, glyph]
export function heritageLook(kind, name, cls) {
  const t = heritageType(kind, name, cls);
  const [label, glyph] = HERITAGE_TYPES[t] || HERITAGE_TYPES.heritage;
  return [t, label, glyph];
}
