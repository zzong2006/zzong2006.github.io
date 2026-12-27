# 문장 작업실

한국어 기술 노트의 원문과 수정본, 글 구성에 대한 메모, A/B 선택을 함께 관리한다.
[문체 스킬](../.agents/skills/zzong-note-style/SKILL.md)은 이 기록에서 확인한 선호를 정리한 문서다.
Codex에서 이 저장소를 열면 [AGENTS.md](../AGENTS.md)에 따라 관련 사례를 참고할 수 있다.
기록만 읽을 때는 서버를 실행할 필요가 없다.

## 실행

저장소 루트에서 Python 3.10 이상으로 실행한다. 별도 패키지는 필요 없다.

**macOS**

```sh
python3 writing-review/studio/studio.py --open
```

**Windows**

```powershell
python writing-review/studio/studio.py --open
```

브라우저에서 [문단 검수](http://127.0.0.1:48330/), [글 구성 검수](http://127.0.0.1:48330/flow),
[A/B 비교](http://127.0.0.1:48330/compare)를 오갈 수 있다. 종료하려면 터미널에서 Ctrl+C를 누른다.
이미 다른 작업실을 실행 중이라면 먼저 종료한다. 시작할 때 터미널에 표시되는 파일 경로로 어느 저장소를 열었는지 확인할 수 있다.

## 다른 컴퓨터에서 이어서 검수하기

**저장은 현재 컴퓨터의 파일에만 반영된다.** 이 저장소는 공개되어 있어 GitHub에 올린 메모, 수정 이력, 선택 기록은 누구나 볼 수 있다. 작업실은 로컬에서만 실행되고 검수 파일은 Quartz가 발행하는 `content/` 밖에 둔다.

1. 검수 후 저장 완료를 확인하고 작업실을 종료한다. `git diff -- writing-review`로 변경 내용을 검토한다.
2. 공유할 변경만 별도 브랜치에서 커밋하고 PR을 머지한다. 문체 지침도 바꿨다면 해당 스킬 파일을 함께 검토한다.
3. 다른 컴퓨터에서 처음 받는 경우 `gh repo clone zzong2006/zzong2006.github.io`를 실행한다. 이미 받은 저장소라면 작업 중인 변경을 먼저 정리하고 `main`에서 `git pull --ff-only`로 갱신한다. 그 뒤 작업실을 실행한다.

같은 문항을 두 기기에서 동시에 수정하면 충돌할 수 있다. 이때는 문항 ID별로 두 변경을 대조한다. 각 기기의 `revision` 숫자만으로 어느 선택이 최신인지 판단할 수 없다.

## 기록 찾기

| 검수 | 원문과 제안 | 사용자 응답 |
| --- | --- | --- |
| 문단 | [style-review.json](feedback/style-review.json)의 `baseline`, `proposal` | 같은 항목의 `revised`, `reason`, `decision`, `confirmed` |
| 글 구성과 드래그한 구절 | [flow-content.json](feedback/flow-content.json) | [flow-reviews.json](feedback/flow-reviews.json) |
| A/B 비교 | [compare-content.json](comparisons/compare-content.json) | [compare-reviews.json](comparisons/compare-reviews.json) |

초기 [직접 수정](feedback/edits.json)과 [재검수](feedback/review.json) 기록도 보존한다.
이전 화면이 필요하면 실행 명령에 각각 `--draft` 또는 `--review`를 추가한다. A/B 비교의 차수는 문단 검수 이력과 별개다.

문단의 이전 제안은 `reviewOf`, 글 구성의 원문은 `originalId`, A/B 후속 문항의 이전 비교는 `followUpOf`로 찾는다.
기존 응답이 있는 문항의 본문과 ID는 유지한다. 문장을 다시 쓰면 새 ID로 추가해야 인용 위치와 선택 당시의 두 안을 보존할 수 있다.

실행 명령에서 `--open` 대신 `--check`를 쓰면 서버를 열지 않고 문항 ID, 출처, 드래그한 구절과 저장된 선택의 연결을 검사한다.
