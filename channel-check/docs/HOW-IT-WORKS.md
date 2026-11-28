# How Channel Check decides

Channel Check never sends your data anywhere and uses no AI model. Every result comes from a small,
readable function in `src/core/checks.ts`, so you can see exactly why something was flagged.

The checks look for the patterns YouTube's public guidance describes for *reused* content and for
*inauthentic* (mass-produced or repetitive) content. The thresholds below are our heuristics, **not
YouTube's internal rules**, and no tool can predict a monetization decision.

| Check | What it measures | Medium | High | Weight |
| --- | --- | --- | --- | --- |
| Title templates | Share of titles that are near-copies (word overlap ≥ 50% after numbers are masked), share of titles with the same 3-word opening, shared title segments | ≥ 35% | ≥ 60% | 22 |
| Description boilerplate | Sentences repeated in ≥ 30% of descriptions; labelled sections ("Note:", "Disclaimer:") in ≥ 50%; words unique to each video | ≥ 30% | ≥ 60% | 22 |
| Duration uniformity | Share of videos within ±max(15 s, 3%) of the median length (needs ≥ 5 videos) | ≥ 50% | ≥ 70% | 16 |
| Reuse disclaimers | Share of descriptions with "Section 107", "fair use", "no copyright infringement intended" and similar | ≥ 20% | ≥ 50% | 14 |
| Upload bursts | Share of videos published on days with 4 or more uploads (high also needs a day with ≥ 5) | ≥ 30% | ≥ 50% | 14 |
| Tag repetition | Share of videos whose tag list is ≥ 85% the same as another video's | ≥ 60% | — | 7 |
| Empty descriptions | Share of videos with a description shorter than 15 characters | ≥ 50% | — | 5 |

**Risk score** = weighted average of the checks that could run (fine 0, low 0.33, medium 0.66, high 1) × 100.
**Band**: high ≥ 55, medium ≥ 28, otherwise low. Two or more high findings always make the band high.
If fewer than three checks could run (for example a pasted list of titles), the band is capped at medium.

## Data sources

- **YouTube Data API v3** with your own key: public videos only. About 1 quota unit per 50 videos.
- **YouTube Studio export**: Analytics → Advanced mode → Content → Export → CSV, file `Table data.csv`.
  Includes private videos, but has no descriptions or tags, so those checks are skipped.
- **Pasted titles**: one per line, optionally `title<TAB>duration<TAB>date`.
