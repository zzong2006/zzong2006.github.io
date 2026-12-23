---
title: "Cross-Encoder 최적화 기법"
tags:
  - retrieval
  - ranking
  - rerank
  - inference
aliases:
  - Reranker 최적화
  - Layer-wise Token Compression
  - LTC
  - MICE
---

여행 앱에서 "비 오는 날 아이와 갈 만한 실내 놀이터" 를 검색했다고 하자. 검색 엔진은 비슷해 보이는 문서 100개를 먼저 꺼낸 다음, 하나씩 자세히 읽고 순서를 다시 정한다.

두 번째 일을 맡는 모델이 cross-encoder 다. 검색어와 문서를 한 입력으로 이어 붙여 읽고 점수 하나를 낸다. 검색어의 단어와 문서의 단어를 직접 맞춰 볼 수 있어 정확하지만, 검색어가 바뀌면 같은 문서도 처음부터 다시 읽어야 한다. ([[Bi-Encoder vs Cross-Encoder]])

# A) 비용을 정하는 네 가지

검색어가 10토큰, 문서 하나가 500토큰이라고 하자. 모델은 28층짜리다.

층 하나는 self-attention 과 MLP 를 묶은 블록이다. 토큰마다 벡터가 하나씩 있고, self-attention 에서 다른 토큰의 정보를 섞은 다음 MLP 에서 토큰마다 따로 계산한다. 이 블록을 28번 지나면 점수가 나온다. ([[transformer|Transformer]])

- 문서 하나를 읽을 때 입력은 510토큰이다.
- 문서 100개면 51,000토큰이고, 토큰마다 28층을 지난다.
- 토큰이 층 하나를 지나는 일이 검색 한 번에 약 143만 번 일어난다.

**비용은 문서 수, 문서 길이, 층 수, 토큰 하나의 계산량을 곱한 값이다.** 최적화 기법은 대부분 이 넷 중 하나를 줄인다.

```mermaid
flowchart LR
    N["문서 수"] --> N1["단계별 랭킹"]
    L["문서 길이"] --> L1["필요한 부분만 읽기"]
    L --> L2["중간 층에서 토큰 합치기"]
    K["층 수 · 모델 크기"] --> K1["distillation, pruning"]
    C["토큰 하나의 계산량"] --> C1["FP8"]
    C --> C2["sparse attention"]
    P["검색할 때 하는 계산"] --> P1["문서 쪽을 미리 계산"]
```

맨 아래의 미리 계산하기는 성격이 다르다. 계산을 없애는 것이 아니라 검색 전에 끝내 둔다. 서로 다른 수를 줄이는 기법은 함께 쓸 수 있다.

# B) 문서 수 줄이기: 단계별 랭킹

**가장 먼저 할 일은 cross-encoder 가 읽을 문서를 줄이는 것이다.** 문서가 100개에서 50개로 줄면 계산도 절반이 된다.

- 앞 단계에서는 단어 일치나 벡터 유사도처럼 계산이 적은 점수로 후보를 거른다.
- cross-encoder 는 끝까지 남은 수십에서 수백 개만 읽는다.
- 너무 많이 거르면 좋은 문서가 앞에서 빠지고, 뒤 단계는 그 문서를 되살릴 수 없다.

이렇게 여러 단계로 나눈 구조가 [[Cascade Ranking System]] 이다.

# C) 문서 길이 줄이기

## C.1) 필요한 부분만 읽기

놀이터 후기가 3,000토큰이어도 검색어와 관련된 문단은 한두 개일 수 있다. 앞부분만 자르거나 관련 문단만 골라 넣으면 입력이 짧아진다. 앞부분만 자르면 뒤쪽에 있는 답을 놓치고, 문단을 고르면 고르는 모델이 하나 더 필요하다. ([[Snippet Selection]])

## C.2) 중간 층에서 토큰 합치기

모델이 읽는 도중에 길이를 줄이는 방법도 있다. 앞쪽 층은 모든 토큰을 읽고, 중간에서 이웃한 토큰 몇 개를 하나로 합친 뒤, 나머지 층은 짧아진 입력만 읽는다. 층별 토큰 압축(Layer-wise Token Compression, LTC)이라고 한다 \[[[Cross-Encoder 최적화 기법#^ref-ltc|1]]\].

**합치는 것은 층이 아니라 토큰이다.** 앞 층의 MLP 까지 끝난 벡터를 이웃끼리 평균 내고, 그 결과를 다음 층의 self-attention 에 넣는다. 아래는 7층과 8층 사이에서 문서 토큰을 네 개씩 합치는 모습이다.

![[img-387434c04b.png]]

- 층은 28개 그대로다. 8층부터 층 하나가 처리하는 토큰이 줄어든다.
- 벡터의 크기도 그대로다. 1,024차원 벡터 네 개를 평균 내면 1,024차원 벡터 하나가 된다.

510토큰을 읽다가 8층부터 40%인 204토큰만 남긴다고 하자. 28층 전체에서 처리하는 토큰 수는 원래의 55%가 된다.

**처음부터 합치지 않는 이유는 앞쪽 층이 검색어와 문서의 단어를 맞춰 보기 때문이다.** "실내" 와 "놀이터" 를 맞춰 보기 전에 주변 단어와 섞으면 그 정보가 흐려진다. 아래는 LTC 논문이 Qwen3-0.6B 로 합치는 위치와 비율을 바꿔 가며 측정한 순위 품질(nDCG@10, 높을수록 좋다)이다 \[[[Cross-Encoder 최적화 기법#^ref-ltc|1]]\].

![[img-ce8c5c67bc.png]]

- **중간 층에서 합치고 다시 학습하면 품질이 유지된다.** 8층부터 40%로 줄였을 때 품질은 0.727 그대로였고, 처리량은 25% 늘었다.
- **너무 일찍 합치면 다시 학습해도 품질이 떨어진다.** 2층부터 20%로 줄이면 0.638 이 된다.
- **학습 없이 붙이려면 뒤쪽 층에서 합쳐야 한다.** 같은 20%라도 20층부터 줄이면 0.722, 2층부터 줄이면 0.287 이다.

늦게 합칠수록 안전하지만 줄어드는 계산도 적다. 처리 토큰이 55%로 줄어도 처리량은 25%만 늘었듯, 계산이 준 만큼 빨라지지도 않는다. 실제 속도는 따로 측정해야 한다.

## C.3) 토큰 줄이기 연구의 흐름

층을 지나면서 토큰을 줄이는 연구는 2020년 무렵부터 이어져 왔고, 방식은 크게 두 가지다.

- **덜 중요한 토큰을 버린다.** PoWER-BERT(2020)는 다른 토큰이 적게 참고한 토큰부터 버린다. 정확도 손실을 1% 미만으로 두고 BERT 추론을 최대 4.5배 빠르게 했다 \[[[Cross-Encoder 최적화 기법#^ref-power|2]]\].
- **토큰 여러 개를 하나로 합친다.** Funnel-Transformer(2020)는 이웃한 벡터 두 개를 평균 내 길이를 절반으로 줄이는 일을 몇 층마다 반복한다 \[[[Cross-Encoder 최적화 기법#^ref-funnel|3]]\]. ToMe(2022)는 이미지 모델에서 비슷한 토큰끼리 합쳐, 다시 학습하지 않고 처리량을 약 2배로 늘렸다 \[[[Cross-Encoder 최적화 기법#^ref-tome|4]]\].

줄이는 자리도 연구마다 다르다. PoWER-BERT 와 ToMe 는 층 안의 self-attention 과 MLP 사이에서 줄이고, LTC 는 층과 층 사이에서 줄인다.

Reranker 에서는 bge-reranker-v2.5-gemma2-lightweight 가 LTC 보다 먼저 같은 자리에서 문서 토큰을 합쳤다. 8층에서 두 개씩 합치고 42층 중 25층에서 계산을 끝내면 계산량이 60% 줄어든다. 이때 여러 언어의 검색을 평가하는 MIRACL 에서 nDCG@10 은 77.3 에서 77.1 이 됐다 \[[[Cross-Encoder 최적화 기법#^ref-bge|5]]\]. LTC 논문은 몇 층에서 얼마나 합쳐야 품질이 유지되는지를 비교했다.

[[token pooling]] 도 이웃 토큰을 합치지만 목적이 다르다. ColBERT 의 token pooling 은 저장할 문서 벡터 수를 줄이고, 위의 방법은 모델이 읽는 도중의 계산을 줄인다.

# D) 층 수와 모델 크기 줄이기

큰 모델의 점수를 작은 모델이 따라 하도록 학습시키는 방법이 [[knowledge distillation]] 이다. 층 일부를 잘라 낸 뒤 다시 학습시키는 pruning 과 함께 쓰기도 한다.

- 작은 모델은 모든 토큰, 모든 문서에서 계산을 아끼므로 효과가 크다.
- 어려운 검색어에서는 큰 모델과 차이가 날 수 있어, 전체 평균과 함께 검색어 유형별 품질도 봐야 한다.

# E) 토큰 하나의 계산량 줄이기

## E.1) FP8

숫자 하나를 16비트 대신 8비트로 저장하고 계산하는 방법이다. 모델 구조는 그대로 두고 메모리와 계산 시간을 줄인다. GPU 와 서빙 엔진이 FP8 계산을 지원해야 빨라진다. ([[FP8 Quantization]])

## E.2) Sparse attention

Attention 은 토큰마다 입력의 다른 토큰을 살펴보는 계산이다. Sparse attention 은 살펴볼 토큰을 일부로 제한한다. 입력이 100만 토큰인 LLM 이 이런 방법을 쓴다. ([[Attention 최적화 기법]])

문서를 하나씩 읽는 cross-encoder 에서는 이득이 작다. 토큰 하나의 계산 중 attention 점수 계산의 비중은 입력이 길수록 커지는데, 510토큰에서는 6%뿐이다.

![[img-af36ea7841.png]]

**입력이 짧으면 attention 을 완전히 없애도 계산은 6%만 준다.** 나머지 94%는 입력 길이와 상관없이 토큰마다 똑같이 드는 계산이다. Sparse attention 은 여러 문서를 한 번에 읽어 입력이 수만 토큰이 될 때 효과가 난다.

# F) 문서 쪽을 미리 계산하기

같은 놀이터 후기가 "실내 놀이터", "비 오는 날 갈 곳", "아이와 주말" 에서 모두 후보로 나온다고 하자. 일반 cross-encoder 는 그 후기를 세 번 처음부터 읽는다.

**문서를 읽는 동안 검색어를 보지 않게 만들면, 문서 쪽 계산을 저장해 두고 다시 쓸 수 있다.**

- **MICE** 는 cross-encoder 안에서 없어도 되는 정보 흐름을 찾아 뺐다. 문서 토큰이 검색어를 보지 않게 막아도 품질이 거의 그대로였고, 계산량은 최대 2.5분의 1로 줄었다 \[[[Cross-Encoder 최적화 기법#^ref-mice|6]]\].
- **KaLM-Reranker** 는 문서를 미리 읽어 저장하고, 검색어가 들어오면 저장한 값을 참조해 점수를 낸다. ([[KaLM-Reranker-V1 - Fast but Not Late Interaction for Compressed Document Reranking|KaLM-Reranker-V1]])

대신 문서마다 저장 공간이 필요하고, 문서가 바뀌면 다시 계산해야 한다. 같은 문서가 자주 후보로 나오는 검색에 맞는다.

# G) 여러 문서를 한 번에 읽기: listwise

지금까지는 문서를 하나씩 채점했다. 이 방식을 pointwise 라고 한다. 문서 100개를 이어 붙여 한 번에 읽고 순서를 정하는 방식은 listwise 다.

- **pointwise**: 후기 A 를 볼 때 후기 B 가 있는지 모른다. 거의 같은 후기 다섯 개가 모두 높은 점수를 받을 수 있다.
- **listwise**: 후보끼리 비교하므로 겹치는 후기를 알아볼 수 있다. 대신 입력이 50,010토큰으로 길어진다.

**listwise 는 빨라지려고 쓰는 방법이 아니라, 계산을 더 써서 품질을 올리는 방법이다.** 앞의 모델로 계산하면 pointwise 의 약 7배가 든다. 입력이 길어 attention 의 비중이 87%까지 커지기 때문이다.

그래서 listwise 에서는 sparse attention 이 효과를 낸다. jina-reranker-v3.5 는 가까운 1,024토큰만 보는 층 3개와 전체를 보는 층 2개를 번갈아 쌓았다. 이전 버전보다 짧은 문서에서 1.22배, 긴 문서에서 1.56배 빨라졌다 \[[[Cross-Encoder 최적화 기법#^ref-jina|7]]\].

# H) 검색 회사 사례

두 회사가 직접 공개한 글의 내용이며, 수치도 각 회사가 측정한 값이다.

## H.1) Perplexity

2026년 12월 글에서 다섯 단계 랭킹을 공개했다 \[[[Cross-Encoder 최적화 기법#^ref-pplx26|8]]\].

```mermaid
flowchart TD
    A["1단계 · 단어 + 벡터 검색
    수만 개"] --> B["2단계 · 단어 점수 다시 계산
    6,000개"]
    B --> C["3단계 · 트리 모델
    50–200개"]
    C --> D["4단계 · 신경망 reranker
    2.5억 파라미터, FP8"]
    D --> E["5단계 · 최종 순서
    출처 신뢰도, 중복 제거"]
```

- **작은 reranker 를 네 세대에 걸쳐 고쳤다.** 크기는 검색을 200ms 안에 끝내는 조건에 맞췄다. 1년 사이 관련도 점수(DCG)가 10% 올랐다.
- **학습 신호를 서비스에서 얻는다.** 2025년 글에 따르면 답변을 만들 때 나오는 신호를 AI 평가와 사용자 반응에 결합해 embedding 과 랭킹 모델을 학습시킨다 \[[[Cross-Encoder 최적화 기법#^ref-pplx25|9]]\].
- **관련도만 보지 않는다.** 출처의 신뢰도를 학습 목표에 넣어, 상위 10개에서 신뢰도 높은 문서를 72% 늘렸다 \[[[Cross-Encoder 최적화 기법#^ref-pplx26|8]]\].

## H.2) Exa

Exa 가 공개한 글은 주로 embedding 모델을 다룬다. 3.0 \[[[Cross-Encoder 최적화 기법#^ref-exa30|10]]\] 과 3.1 \[[[Cross-Encoder 최적화 기법#^ref-exa31|11]]\] 의 품질 개선 요인으로 모두 새 embedding 모델을 꼽았다. 검색 과정에 reranker 도 있지만 \[[[Cross-Encoder 최적화 기법#^ref-exacompose|12]]\], 구조와 크기는 여기서 인용한 글들에 나오지 않는다.

- **Dynamic Highlights** 는 검색된 문서를 모두 이어 붙여 한 번에 읽고, LLM 에 넘길 토큰을 고른다 \[[[Cross-Encoder 최적화 기법#^ref-exahl|13]]\].
- 문서끼리 비교하므로 좋은 문서에서 더 많이 가져오고 겹치는 내용은 뺀다.
- 문서 순서가 아니라 토큰을 고른다는 점만 다르고, 여러 문서를 한 번에 읽는 방식은 listwise 와 같다.

## H.3) 공통된 방향

**두 회사 모두 순서를 정하는 데서 멈추지 않고, LLM 이 읽을 분량까지 줄인다.** Perplexity 는 검색 결과 발췌문을 70% 줄였고 \[[[Cross-Encoder 최적화 기법#^ref-pplx26|8]]\], Exa 는 문서 전체를 넘길 때보다 토큰을 95% 줄였다고 밝혔다 \[[[Cross-Encoder 최적화 기법#^ref-exahl|13]]\]. 검색 결과를 읽는 쪽이 사람에서 LLM 으로 바뀌면서, 읽을 분량이 곧 비용이 됐기 때문이다.

# I) 상황별 선택

- **후보가 수백 개를 넘는다**: 앞 단계를 보강해 cross-encoder 가 읽을 문서부터 줄인다.
- **짧은 문서를 하나씩 읽는다**: FP8 과 작은 모델을 먼저 시도한다. Sparse attention 은 효과가 거의 없다.
- **문서가 길다**: 필요한 문단만 넣거나 중간 층에서 토큰을 합친다. 다시 학습할 수 있는지에 따라 합칠 위치가 달라진다.
- **같은 문서가 자주 후보로 나온다**: 문서 쪽을 미리 계산하는 구조가 맞는다.
- **비슷한 문서가 상위에 몰린다**: listwise 를 검토하고, 늘어나는 계산은 sparse attention 으로 줄인다.

**평균 품질이 같아도 순서까지 같다는 뜻은 아니다.** 최적화한 모델은 nDCG 가 그대로여도 1위 문서가 바뀔 수 있다. 배포하기 전에 원래 모델과 상위 결과가 얼마나 겹치는지 함께 본다.

# 부록: 식과 설정

**attention 비중과 listwise 비용**은 Qwen3-0.6B 공개 설정으로 계산한 값이고, 속도를 측정한 값이 아니다.

- 설정: hidden 1,024, FFN 3,072, query head 16개, key·value head 8개, head 크기 128, 28층
- 길이와 상관없는 계산: 토큰 하나가 층 하나를 지날 때 곱셈 15,728,640번
- attention 점수 계산: 입력이 $L$ 토큰이면 평균 $2048L$번 (앞쪽 토큰만 보므로 평균 $L/2$개를 본다)

$$
\text{attention 비중} = \frac{2048L}{2048L + 15{,}728{,}640}
$$

- $L=510$ 이면 6.2%, $L=50{,}010$ 이면 86.7% 다.
- 문서 100개의 계산량은 listwise 가 pointwise 의 6.9배다.

**LTC 의 처리 토큰 수**는 앞 7개 층이 510개, 뒤 21개 층이 204개를 처리하므로 $(7 \times 510 + 21 \times 204) / (28 \times 510) = 0.55$ 다.

- 논문의 품질·처리량은 Qwen3-0.6B 로 TREC DL19 passage 를 채점한 결과다 \[[[Cross-Encoder 최적화 기법#^ref-ltc|1]]\]. 처리량은 초당 검색어 5.35개에서 6.69개로 늘었다.
- 논문은 pointwise 에서는 입력 전체를, listwise 에서는 문서 토큰만 합쳤다. bge-reranker 는 하나씩 채점하면서도 문서 토큰만 합친다.
- 학습 없이 합친 실험은 원래 모델을 따로 학습해 기준값이 0.728 이다.

# References

1. [Layer-wise Token Compression for Efficient Document Reranking](https://arxiv.org/abs/2605.20683) (LTC, arXiv 2605.20683) ^ref-ltc
2. [PoWER-BERT: Accelerating BERT Inference via Progressive Word-vector Elimination](https://arxiv.org/abs/2001.08950) (arXiv 2001.08950) ^ref-power
3. [Funnel-Transformer: Filtering out Sequential Redundancy for Efficient Language Processing](https://arxiv.org/abs/2006.03236) (arXiv 2006.03236) ^ref-funnel
4. [Token Merging: Your ViT But Faster](https://arxiv.org/abs/2210.09461) (ToMe, arXiv 2210.09461) ^ref-tome
5. [BAAI/bge-reranker-v2.5-gemma2-lightweight 모델 카드](https://huggingface.co/BAAI/bge-reranker-v2.5-gemma2-lightweight) (Hugging Face) ^ref-bge
6. [MICE: Minimal Interaction Cross-Encoders for efficient Re-ranking](https://arxiv.org/abs/2602.16299) (arXiv 2602.16299) ^ref-mice
7. [jina-reranker-v3.5: An Efficient Listwise Reranker with Hybrid Attention and Self-Distillation](https://arxiv.org/abs/2607.18152) (arXiv 2607.18152) ^ref-jina
8. [Perplexity: Introducing the improved Perplexity Search API](https://www.perplexity.ai/hub/blog/improving-perplexity-search-api) (2026-12-21) ^ref-pplx26
9. [Perplexity: Architecting and Evaluating an AI-First Search API](https://www.perplexity.ai/hub/blog/architecting-and-evaluating-an-ai-first-search-api) (2025-09-25) ^ref-pplx25
10. [Exa 3.0](https://exa.ai/blog/exa-3) (2026-10) ^ref-exa30
11. [Exa 3.1](https://exa.ai/blog/exa-3-1) (2026-12) ^ref-exa31
12. [Exa: Composing a Search Engine](https://exa.ai/blog/composing-a-search-engine) (2026-04-17) ^ref-exacompose
13. [Exa: Dynamic Highlights](https://exa.ai/blog/dynamic-highlights) (2026-08) ^ref-exahl
