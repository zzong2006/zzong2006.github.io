// 한 폴더에서 먼저 읽기 좋은 글과 그 이유. evidence 는 검토한 예시가
// 본문에서 사라졌을 때 추천을 보류하기 위한 확인용 문구다.
export const readingList = [
  {
    slug: "machine_learning/distribution_shift/non-stationary",
    reason: "추천에서 오래된 관측의 비중을 줄이는 이유",
    evidence: ["지수가중이동평균", "탐색을 끝까지 유지"],
  },
  {
    slug: "retrieval/sparse/inverted-index",
    reason: "문서 네 개로 따라가는 역색인과 AND·OR 검색",
    evidence: ["Quick Foxes", "교집합"],
  },
  {
    slug: "retrieval/sparse/bm25",
    reason: "같은 문서 네 개로 비교한 단어별 점수",
    evidence: ["quick fox", "TF 포화", "0.520"],
  },
  {
    slug: "retrieval/indexing/hnsw",
    reason: "한 층에서 길을 잃는 예와 탐색 범위 조절법",
    evidence: ["지역 최솟값", "ef_search", "ef_construction"],
  },
  {
    slug: "retrieval/ranking/cross-encoder-최적화-기법",
    reason: "문서와 토큰을 줄일 때 놓칠 수 있는 검색 결과",
    evidence: ["토큰 합치기", "1위 문서", "상위 결과"],
  },
  {
    slug: "machine_learning/metrics/accuracy",
    reason: "정확도 99%인 두 스팸 필터의 AUC 비교",
    evidence: ["스팸", "99%", "AUC 는 0.5"],
  },
  {
    slug: "machine_learning/loss/cross-entropy",
    reason: "색깔 공 예제로 비교하는 엔트로피와 교차 엔트로피",
    evidence: ["빨간/녹색/노랑", "0.8/0.1/0.1"],
  },
]
