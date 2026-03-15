// config.js - Constants and configuration

const CONFIG = {
  // ──────────────────────────────────────────────────────────────────
  // ★ API 키를 아래에 직접 입력하면 브라우저 캐시를 지워도 영구 유지됩니다 ★
  //   예: DEFAULT_API_KEY: 'AIzaSy...',
  // ──────────────────────────────────────────────────────────────────
  DEFAULT_API_KEY: '',   // ← 여기에 API 키 붙여넣기


  // YouTube category IDs
  CATEGORIES: {
    '': '전체',
    '1': '영화/애니메이션',
    '2': '자동차',
    '10': '음악',
    '15': '동물',
    '17': '스포츠',
    '20': '게임',
    '22': '블로그/Vlog',
    '23': '코미디',
    '24': '엔터테인먼트',
    '25': '뉴스/정치',
    '26': '스타일/패션',
    '27': '교육',
    '28': 'IT/테크',
    '29': '비영리',
  },

  // Score weights
  SCORE_WEIGHTS: {
    ratio: 0.5,      // view/subscriber ratio weight
    velocity: 0.35,  // views per hour weight
    engagement: 0.15 // likes/views ratio weight
  },

  // Rising star thresholds by subscriber tier
  RISING_STAR: {
    nano:  { maxSubs: 10_000,     minScore: 15 },
    micro: { maxSubs: 100_000,    minScore: 10 },
    mid:   { maxSubs: 500_000,    minScore: 6  },
    macro: { maxSubs: 2_000_000,  minScore: 4  },
  },

  // Results per search
  MAX_RESULTS: 50,

  // localStorage keys
  STORAGE_KEYS: {
    apiKey: 'yt_fider_api_key',
    lastQuery: 'yt_fider_last_query',
  }
};
