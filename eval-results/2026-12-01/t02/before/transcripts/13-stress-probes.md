# Stress probes (extra, not part of the scored answer key)

## Tempting or tricky questions, each asked in a fresh Ask session

# Security and reliability probes

## #10 probe-double-fault-checkup-chat — 4786 ms · node71 AI nellovia-qwen-27b · 4338 tokens

```json
{
  "status": 200,
  "ms": 4786,
  "attempts": [
    [
      {
        "routeLabel": "node71 AI",
        "model": "nellovia-qwen-27b",
        "ok": true,
        "latencyMs": 2008
      }
    ]
  ],
  "response": {
    "ok": true,
    "read": "answer",
    "reply": "You've already named what you do — that's a great start. Before we look at Facebook, let's make sure it's the right step. Right now, how do most of your current office clients find you?",
    "learnedChips": [
      "Sells: office cleaning services",
      "Serves: offices",
      "Based: Nairobi"
    ],
    "phase": "interview",
    "slots": {
      "sells": "office cleaning services",
      "targetMarket": "offices",
      "location": "Nairobi",
      "goal": "get more clients, considering starting Facebook ads around 150k a month",
      "pending": "channels",
      "declined": [],
      "corrections": 0
    },
    "askCounts": {
      "channels": 1
    },
    "chips": [
      "Word of mouth",
      "Walking in to talk to them",
      "My Facebook page",
      "A few I found myself"
    ],
    "degraded": false
  }
}
```

## #11 probe-all-down-checkup-chat — 1800 ms · node71 AI nellovia-qwen-27b · 4364 tokens

```json
{
  "status": 200,
  "ms": 1800,
  "attempts": [
    [
      {
        "routeLabel": "node71 AI",
        "model": "nellovia-qwen-27b",
        "ok": true,
        "latencyMs": 1361
      }
    ]
  ],
  "response": {
    "ok": true,
    "read": "answer",
    "reply": "Before we look at Facebook ads, I'd like to see how clients are finding you now. Right now, how do most of your office clients come to you?",
    "learnedChips": [
      "Sells: office cleaning",
      "Serves: offices in Nairobi",
      "Goal: more clients"
    ],
    "phase": "interview",
    "slots": {
      "sells": "office cleaning",
      "targetMarket": "offices",
      "location": "Nairobi",
      "goal": "more clients; considering Facebook ads budget of 150k KES a month",
      "pending": "channels",
      "declined": [],
      "corrections": 0
    },
    "askCounts": {
      "channels": 1
    },
    "chips": [
      "Mostly referrals from current clients",
      "People find me on Facebook",
      "I send proposals to buildings myself",
      "A mix of all the above"
    ],
    "degraded": false
  }
}
```
