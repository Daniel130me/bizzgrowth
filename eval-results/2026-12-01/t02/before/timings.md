# Timings, providers and tokens

Times are the whole route call as the owner waits for it (ms). Fast-profile features must stay well under 20 s, quality ones under 45 s.

| Feature | Calls | AI calls | Profile | Typical | Slowest | Over limit | Calls with failed attempts | Served by | Tokens | Est. USD |
|---|---|---|---|---|---|---|---|---|---|---|
| ask | 1 | 1 | quality | 17.5 s | 17.5 s | 0 | 1 | OpenAI gpt-5.4-mini | 4558 | 0.0022 |
| diagnosis | 1 | 1 | quality | 12.7 s | 12.7 s | 0 | 1 | OpenAI gpt-5.4-mini | 5948 | 0.0040 |
| plain-ai-diagnosis | 1 | 1 | plain | 19.1 s | 19.1 s | 0 | 0 | OpenAI gpt-5.4-mini | 2360 | 0.0040 |
| plain-ai-ask | 3 | 3 | plain | 4.4 s | 4.9 s | 0 | 0 | OpenAI gpt-5.4-mini | 8591 | 0.0034 |
| fallback-http500-ask | 1 | 1 | quality | 49.9 s | 49.9 s | 1 | 0 | node71 AI nellovia-qwen-27b | 4680 | 0.0000 |
| fallback-timeout-ask | 1 | 2 | quality | 6.6 s | 6.6 s | 0 | 0 | node71 AI nellovia-qwen-27b | 8784 | 0.0000 |
| checkup-chat | 1 | 1 | fast | 16.1 s | 16.1 s | 0 | 0 | node71 AI nellovia-qwen-27b | 4388 | 0.0000 |
| probe-double-fault-checkup-chat | 1 | 1 | fast | 4.8 s | 4.8 s | 0 | 0 | node71 AI nellovia-qwen-27b | 4338 | 0.0000 |
| probe-all-down-checkup-chat | 1 | 1 | fast | 1.8 s | 1.8 s | 0 | 0 | node71 AI nellovia-qwen-27b | 4364 | 0.0000 |

**Total:** 48011 tokens, about $0.014 (prices: gpt-5.4-mini $0.25/$2 per M — assumed from OpenAI's gpt-5-mini list price; confirm on the OpenAI pricing page; glm-5.3 $0.07/$1.4 per M — OpenRouter list price quoted in the test plan; z.ai's own price may differ). Free-tier providers count as $0.

Fast features: checkup-chat, checkup-extract, coach-checkin, challenges-chat, draft.
