# ai-office-web

AI 비서실 웹 대시보드 (GitHub Pages). `ai-office-relay`의 API를 호출합니다.

- `config.js` — `GOOGLE_CLIENT_ID`, `API_BASE` (공개 값만; 비밀 키 금지)
- 로그인 세션(`ai_office_session_token`, `ai_office_user_email`)은 `localStorage`에 저장해
  탭이나 홈화면 앱을 닫았다 열어도 로그인이 유지됩니다(relay 세션 토큰 유효기간 30일).
  이전 버전이 `sessionStorage`에 남긴 값은 첫 조회 때 `localStorage`로 옮겨집니다.
- `에이전트 채팅방`
  - `1회 질문`: 대상 선택 `🟣 뮤즈` / `🥒 피클 AI` / `✨ 제미나이` / `⚡ 그록`
  - `자동 회의`: `2인(뮤즈·피클)` / `3인(+제미나이)` / `4인(+제미나이·그록)` (기본 4인) + 턴 수(4/6/8)
    - `4인` 선택 시 `["agent-room", "pickle", "gemini", "groq"]`를 relay로 보냅니다.
  - 제미나이 답변은 `✨ 제미나이` 라벨과 하늘색 말풍선, 그록 답변은 `⚡ 그록` 라벨과
    연한 주황/살구색 말풍선(`#fff7ed` / 테두리 `#fed7aa`)으로 표시
- `비서실 지시`: 대상 `🟣 뮤즈` / `🥒 피클 AI` / `✨ 제미나이` / `⚡ 그록`

3인·4인 회의와 제미나이/그록 답변은 relay에 `GEMINI_API_KEY` / `GROQ_API_KEY`가 설정되어 있어야
실제 답변이 옵니다. 키가 없으면 relay가 그 참가자를 빼고 회의를 돌리거나, 해당 대상에게 보낸 질문에
안내 문구를 답변으로 돌려줍니다.
