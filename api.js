// api.js - YouTube Data API v3 communication layer

class YouTubeAPI {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.BASE_URL = 'https://www.googleapis.com/youtube/v3';
  }

  setApiKey(key) {
    this.apiKey = key;
    localStorage.setItem(CONFIG.STORAGE_KEYS.apiKey, key);
  }

  /**
   * Load API key with priority:
   *   1. config.js DEFAULT_API_KEY (hardcoded — survives cache clears)
   *   2. localStorage (saved via modal UI)
   */
  static loadApiKey() {
    if (CONFIG.DEFAULT_API_KEY && CONFIG.DEFAULT_API_KEY.trim()) {
      return CONFIG.DEFAULT_API_KEY.trim();
    }
    return localStorage.getItem(CONFIG.STORAGE_KEYS.apiKey) || '';
  }

  async _fetch(endpoint, params) {
    const url = new URL(`${this.BASE_URL}/${endpoint}`);
    params.key = this.apiKey;
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });

    const response = await fetch(url.toString());
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const msg = err?.error?.message || `HTTP ${response.status}`;
      if (response.status === 403) throw new Error(`API 키 오류 또는 쿼터 초과: ${msg}`);
      if (response.status === 400) throw new Error(`잘못된 요청: ${msg}`);
      throw new Error(`API 오류: ${msg}`);
    }
    return response.json();
  }

  /**
   * Search for videos published within the given date range
   * @param {string} query - search keyword
   * @param {string} publishedAfter - ISO date string
   * @param {string} regionCode - e.g. 'KR', 'US', ''
   * @param {string} relevanceLanguage - e.g. 'ko', 'en', ''
   * @param {string} videoCategoryId - YouTube category ID
   * @returns {Array} video items
   */
  async searchVideos(query, publishedAfter, regionCode, relevanceLanguage, videoCategoryId) {
    const params = {
      part: 'snippet',
      type: 'video',
      order: 'viewCount',
      publishedAfter,
      maxResults: CONFIG.MAX_RESULTS,
      q: query || undefined,
      regionCode: regionCode || undefined,
      relevanceLanguage: relevanceLanguage || undefined,
      videoCategoryId: videoCategoryId || undefined,
    };

    const data = await this._fetch('search', params);
    return data.items || [];
  }

  /**
   * Get detailed video statistics and snippet for a list of video IDs
   * @param {string[]} videoIds
   * @returns {Object} map of videoId -> video data
   */
  async getVideoDetails(videoIds) {
    if (!videoIds || videoIds.length === 0) return {};
    const chunks = this._chunkArray(videoIds, 50);
    const results = {};

    for (const chunk of chunks) {
      const data = await this._fetch('videos', {
        part: 'statistics,snippet,contentDetails',
        id: chunk.join(','),
      });
      (data.items || []).forEach(item => {
        results[item.id] = item;
      });
    }
    return results;
  }

  /**
   * Get channel details (subscriber count, thumbnail, etc.)
   * @param {string[]} channelIds
   * @returns {Object} map of channelId -> channel data
   */
  async getChannelDetails(channelIds) {
    if (!channelIds || channelIds.length === 0) return {};
    const uniqueIds = [...new Set(channelIds)];
    const chunks = this._chunkArray(uniqueIds, 50);
    const results = {};

    for (const chunk of chunks) {
      const data = await this._fetch('channels', {
        part: 'statistics,snippet,brandingSettings',
        id: chunk.join(','),
      });
      (data.items || []).forEach(item => {
        results[item.id] = item;
      });
    }
    return results;
  }

  /**
   * Full pipeline: search → video details → channel details
   */
  async fetchTrendingData(options) {
    const {
      query = '',
      daysBack = 7,
      regionCode = '',
      relevanceLanguage = '',
      videoCategoryId = '',
    } = options;

    const publishedAfter = new Date(
      Date.now() - daysBack * 24 * 60 * 60 * 1000
    ).toISOString();

    // Step 1: search
    const searchItems = await this.searchVideos(
      query, publishedAfter, regionCode, relevanceLanguage, videoCategoryId
    );

    if (!searchItems.length) return [];

    // Step 2: video details
    const videoIds = searchItems.map(item => item.id.videoId).filter(Boolean);
    const videoDetails = await this.getVideoDetails(videoIds);

    // Step 3: channel details
    const channelIds = searchItems.map(item => item.snippet.channelId).filter(Boolean);
    const channelDetails = await this.getChannelDetails(channelIds);

    // Step 4: assemble
    const videoData = searchItems.map(item => {
      const vid = videoDetails[item.id.videoId];
      const ch = channelDetails[item.snippet.channelId];
      if (!vid || !ch) return null;

      const stats = vid.statistics || {};
      const chStats = ch.statistics || {};
      const snippet = vid.snippet || {};
      const chSnippet = ch.snippet || {};

      const videoInfo = {
        videoId: item.id.videoId,
        title: snippet.title,
        description: snippet.description,
        publishedAt: snippet.publishedAt,
        thumbnail: snippet.thumbnails?.high?.url || snippet.thumbnails?.default?.url,
        viewCount: stats.viewCount || 0,
        likeCount: stats.likeCount || 0,
        commentCount: stats.commentCount || 0,
        duration: vid.contentDetails?.duration,
        channelId: snippet.channelId,
        channelTitle: snippet.channelTitle,
      };

      const channelInfo = {
        channelId: ch.id,
        title: chSnippet.title,
        description: chSnippet.description,
        thumbnail: chSnippet.thumbnails?.high?.url || chSnippet.thumbnails?.default?.url,
        subscriberCount: chStats.subscriberCount || 0,
        videoCount: chStats.videoCount || 0,
        viewCount: chStats.viewCount || 0,
        country: chSnippet.country,
        bannerUrl: ch.brandingSettings?.image?.bannerExternalUrl,
      };

      const trendScore = TrendScorer.calcTrendScore(videoInfo, channelInfo);
      videoInfo.trendScore = trendScore;

      return { videoInfo, channelInfo };
    }).filter(Boolean);

    // Step 5: group by channel, pick best per channel
    const channelMap = {};
    videoData.forEach(({ videoInfo, channelInfo }) => {
      const cid = channelInfo.channelId;
      if (!channelMap[cid]) {
        channelMap[cid] = { channelInfo, videos: [] };
      }
      channelMap[cid].videos.push(videoInfo);
    });

    // Aggregate and sort
    const channels = Object.values(channelMap).map(({ channelInfo, videos }) => {
      const aggregated = TrendScorer.aggregateChannelScore(videos);
      return { channelInfo, videos, aggregated };
    });

    return channels;
  }

  _chunkArray(arr, size) {
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size));
    }
    return chunks;
  }
}
