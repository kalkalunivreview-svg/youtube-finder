// scorer.js - Trend scoring engine

class TrendScorer {
  /**
   * Calculate view-to-subscriber ratio score
   * @param {number} views
   * @param {number} subscribers
   * @returns {number} ratio (0 ~ ∞, higher = more viral relative to channel size)
   */
  static calcRatio(views, subscribers) {
    if (!subscribers || subscribers === 0) return 0;
    return views / subscribers;
  }

  /**
   * Calculate velocity: views per hour since upload
   * @param {number} views
   * @param {string} publishedAt ISO date string
   * @returns {number} views per hour
   */
  static calcVelocity(views, publishedAt) {
    const now = Date.now();
    const uploadTime = new Date(publishedAt).getTime();
    const hoursElapsed = (now - uploadTime) / (1000 * 60 * 60);
    if (hoursElapsed <= 0) return 0;
    return views / hoursElapsed;
  }

  /**
   * Calculate engagement score (likes / views)
   * @param {number} likes
   * @param {number} views
   * @returns {number} 0 ~ 1
   */
  static calcEngagement(likes, views) {
    if (!views || views === 0) return 0;
    return likes / views;
  }

  /**
   * Normalize a value to 0-100 scale with log smoothing
   */
  static normalize(value, min = 0, max = 10) {
    if (max === min) return 0;
    // log normalization to handle extreme outliers
    const logVal = Math.log1p(value);
    const logMax = Math.log1p(max);
    const logMin = Math.log1p(min);
    if (logMax === logMin) return 50;
    return Math.min(100, Math.max(0, ((logVal - logMin) / (logMax - logMin)) * 100));
  }

  /**
   * Calculate a comprehensive trend score for a video's channel
   * @param {Object} video - { viewCount, likeCount, publishedAt }
   * @param {Object} channel - { subscriberCount }
   * @returns {Object} { totalScore, ratio, velocity, engagement, isRisingStar }
   */
  static calcTrendScore(video, channel) {
    const views = parseInt(video.viewCount) || 0;
    const likes = parseInt(video.likeCount) || 0;
    const subs = parseInt(channel.subscriberCount) || 1;

    const ratio = this.calcRatio(views, subs);
    const velocity = this.calcVelocity(views, video.publishedAt);
    const engagement = this.calcEngagement(likes, views);

    // Normalize each component
    const ratioScore = this.normalize(ratio, 0, 5);
    const velocityScore = this.normalize(velocity, 0, 50000);
    const engagementScore = this.normalize(engagement, 0, 0.1);

    const w = CONFIG.SCORE_WEIGHTS;
    const totalScore = (
      ratioScore * w.ratio +
      velocityScore * w.velocity +
      engagementScore * w.engagement
    );

    const isRisingStar = this.detectRisingStar(subs, ratio, totalScore);

    return {
      totalScore: Math.round(totalScore * 10) / 10,
      ratio: Math.round(ratio * 100) / 100,
      velocity: Math.round(velocity),
      engagement: Math.round(engagement * 1000) / 10, // as percentage
      isRisingStar,
    };
  }

  /**
   * Detect if a channel is a rising star
   */
  static detectRisingStar(subscribers, ratio, score) {
    const tiers = CONFIG.RISING_STAR;
    for (const tier of Object.values(tiers)) {
      if (subscribers <= tier.maxSubs && ratio >= tier.minScore) {
        return true;
      }
    }
    return false;
  }

  /**
   * Aggregate scores from multiple videos for a channel
   * @param {Array} videos - array of video objects with scores
   * @returns {Object} aggregated channel trend data
   */
  static aggregateChannelScore(videos) {
    if (!videos || videos.length === 0) return null;

    const totalViews = videos.reduce((sum, v) => sum + (parseInt(v.viewCount) || 0), 0);
    const avgScore = videos.reduce((sum, v) => sum + (v.trendScore?.totalScore || 0), 0) / videos.length;
    const maxScore = Math.max(...videos.map(v => v.trendScore?.totalScore || 0));
    const isRisingStar = videos.some(v => v.trendScore?.isRisingStar);
    const bestVideo = videos.reduce((best, v) =>
      (v.trendScore?.totalScore || 0) > (best.trendScore?.totalScore || 0) ? v : best, videos[0]);

    return { totalViews, avgScore, maxScore, isRisingStar, bestVideo, videoCount: videos.length };
  }
}
