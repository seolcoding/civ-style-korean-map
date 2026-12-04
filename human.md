# human.md — 사람이 직접 해야 하는 일

Claude 가 자동화할 수 없는 일(계정·결제·외부 서비스 설정·판단)을 모아 둡니다. 끝낸 항목은 `[x]` 로 바꾸고 날짜를 적어 주세요. 다른 작업에서 생긴 할 일도 여기에 이어서 적습니다.

## 크레딧 · 문의 창구 (2026-12-04)

자동으로 되는 것: 사이트 "정보 · 문의" 창의 크레딧, GitHub 문의 이슈 양식, 이메일 문의 버튼(ssalssi1@gmail.com), 새 이슈 자동 라벨(`inquiry` / `data` / `logo`)과 접수 댓글(`.github/workflows/triage.yml`).

- [ ] **`dev` → `main` 머지로 프로덕션 반영.** 크레딧·문의 변경은 지금 `dev` 프리뷰(https://dev.kankan-korea.pages.dev)에만 있습니다. 프리뷰에서 오른쪽 아래 "정보 · 문의"를 눌러 확인한 뒤 `dev` → `main` PR 을 머지해 주세요.
- [ ] **GitHub 알림 켜기.** 저장소 페이지 오른쪽 위 Watch → "All Activity"(또는 Custom → Issues). 새 문의·신고 이슈가 메일로 옵니다. https://github.com/seolcoding/civ-style-korean-map
- [ ] **Gmail 필터 만들기.** 이메일 문의 제목은 `[칸칸대한민국] 문의` 로 시작합니다. Gmail 검색창에 `subject:"[칸칸대한민국]"` → 필터 만들기 → 라벨 "칸칸" 붙이기, 중요 표시. GitHub 알림 메일도 `from:notifications@github.com civ-style-korean-map` 으로 같은 라벨에 넣으면 한곳에서 봅니다.
- [ ] **답장 약속 지키기.** 자동 접수 댓글이 "보통 3일 안에 답드린다"고 말합니다. 기한을 바꾸려면 `.github/workflows/triage.yml` 의 문구를 고치면 됩니다.
- [ ] **(선택) 공개 메일 주소 분리.** 개인 Gmail 이 사이트와 README 에 공개되어 스팸이 늘 수 있습니다. 별도 주소(예: Gmail 별칭 `ssalssi1+kankan@gmail.com`, 또는 도메인을 사면 `hello@도메인`)로 바꾸려면 `web/site.json` 의 `contact_email` 한 줄과 README 를 고치면 됩니다.
- [ ] **(선택) 로고 삭제 요청 처리.** `logo` 라벨 이슈는 권리자 확인 후 `web/data/logos.json` 과 `web/assets/logos/` 에서 내리고, `web/data/corrections.json` 에 정정 기록을 남깁니다. Claude 에게 이슈 번호를 주면 PR 까지 만들 수 있습니다.
