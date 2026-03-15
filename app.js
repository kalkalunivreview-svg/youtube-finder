// app.js - Main application logic

class App {
  constructor() {
    this.api = new YouTubeAPI(YouTubeAPI.loadApiKey());
    this.channels = [];
    this.filteredChannels = [];
    this.isLoading = false;

    this.filters = {
      query: '',
      daysBack: 7,
      language: '',
      regionCode: '',
      categoryId: '',
      sortBy: 'score', // 'score' | 'views' | 'ratio' | 'velocity' | 'subs_asc'
      showRisingOnly: false,
    };

    this._initDOM();
    this._bindEvents();
    this._checkApiKey();
  }

  _initDOM() {
    this.els = {
      searchInput: document.getElementById('search-input'),
      searchBtn: document.getElementById('search-btn'),
      languageFilter: document.getElementById('language-filter'),
      regionFilter: document.getElementById('region-filter'),
      categoryFilter: document.getElementById('category-filter'),
      daysFilter: document.getElementById('days-filter'),
      sortSelect: document.getElementById('sort-select'),
      risingOnlyToggle: document.getElementById('rising-only-toggle'),
      cardGrid: document.getElementById('card-grid'),
      resultCount: document.getElementById('result-count'),
      loadingOverlay: document.getElementById('loading-overlay'),
      errorBanner: document.getElementById('error-banner'),
      errorMsg: document.getElementById('error-msg'),
      apiKeyInput: document.getElementById('api-key-input'),
      saveKeyBtn: document.getElementById('save-key-btn'),
      apiKeyModal: document.getElementById('api-key-modal'),
      openSettingsBtn: document.getElementById('open-settings-btn'),
      closeModalBtn: document.getElementById('close-modal-btn'),
      modalOverlay: document.getElementById('modal-overlay'),
    };

    // Populate category filter
    const catSelect = this.els.categoryFilter;
    Object.entries(CONFIG.CATEGORIES).forEach(([id, name]) => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = name;
      catSelect.appendChild(opt);
    });

    // Show stored API key (masked) and status badge
    this.els.keyStatusBadge = document.getElementById('key-status-badge');
    const storedKey = YouTubeAPI.loadApiKey();
    if (storedKey) {
      this.els.apiKeyInput.value = storedKey;
    }
    this._updateKeyStatusBadge(storedKey);
  }

  _bindEvents() {
    this.els.searchBtn.addEventListener('click', () => this._search());
    this.els.searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') this._search();
    });

    this.els.languageFilter.addEventListener('change', () => {
      this.filters.language = this.els.languageFilter.value;
      const langToRegion = { ko: 'KR', en: 'US', ja: 'JP', zh: 'TW', es: 'ES', fr: 'FR' };
      this.filters.regionCode = langToRegion[this.filters.language] || '';
    });

    this.els.categoryFilter.addEventListener('change', () => {
      this.filters.categoryId = this.els.categoryFilter.value;
    });

    this.els.daysFilter.addEventListener('change', () => {
      this.filters.daysBack = parseInt(this.els.daysFilter.value);
    });

    this.els.sortSelect.addEventListener('change', () => {
      this.filters.sortBy = this.els.sortSelect.value;
      this._applySort();
    });

    this.els.risingOnlyToggle.addEventListener('change', () => {
      this.filters.showRisingOnly = this.els.risingOnlyToggle.checked;
      this._applySort();
    });

    // API key modal
    this.els.openSettingsBtn.addEventListener('click', () => this._openModal());
    this.els.closeModalBtn.addEventListener('click', () => this._closeModal());
    this.els.modalOverlay.addEventListener('click', () => this._closeModal());
    this.els.saveKeyBtn.addEventListener('click', () => this._saveApiKey());
    this.els.apiKeyInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') this._saveApiKey();
    });
  }

  _checkApiKey() {
    if (!YouTubeAPI.loadApiKey()) {
      this._openModal();
    }
  }

  _openModal() {
    // refresh badge every time modal opens
    const currentKey = YouTubeAPI.loadApiKey();
    if (currentKey) this.els.apiKeyInput.value = currentKey;
    this._updateKeyStatusBadge(currentKey);
    this.els.apiKeyModal.classList.add('active');
    this.els.apiKeyInput.focus();
  }

  _updateKeyStatusBadge(key) {
    if (!this.els.keyStatusBadge) return;
    if (key) {
      const source = CONFIG.DEFAULT_API_KEY && CONFIG.DEFAULT_API_KEY.trim() ? 'config.js' : 'localStorage';
      this.els.keyStatusBadge.textContent = `✓ 저장됨 (${source})`;
      this.els.keyStatusBadge.style.display = 'inline-block';
    } else {
      this.els.keyStatusBadge.style.display = 'none';
    }
  }

  _closeModal() {
    this.els.apiKeyModal.classList.remove('active');
  }

  _saveApiKey() {
    const key = this.els.apiKeyInput.value.trim();
    if (!key) {
      this._showError('API 키를 입력해주세요.');
      return;
    }
    this.api.setApiKey(key);
    this.api.apiKey = key;  // update in-memory key immediately
    this._updateKeyStatusBadge(key);
    this._closeModal();
    this._hideError();
    this._showToast('API 키가 저장되었습니다 ✓');
  }

  async _search() {
    if (this.isLoading) return;
    const apiKey = YouTubeAPI.loadApiKey();
    if (!apiKey) {
      this._openModal();
      return;
    }

    this.filters.query = this.els.searchInput.value.trim();
    this.api.setApiKey(apiKey);

    this._setLoading(true);
    this._hideError();
    this.els.cardGrid.innerHTML = '';
    this.els.resultCount.textContent = '';

    try {
      const channels = await this.api.fetchTrendingData({
        query: this.filters.query,
        daysBack: this.filters.daysBack,
        regionCode: this.filters.regionCode,
        relevanceLanguage: this.filters.language,
        videoCategoryId: this.filters.categoryId,
      });

      this.channels = channels;
      this._applySort();
    } catch (err) {
      this._showError(err.message || '알 수 없는 오류가 발생했습니다.');
    } finally {
      this._setLoading(false);
    }
  }

  _applySort() {
    let list = [...this.channels];

    if (this.filters.showRisingOnly) {
      list = list.filter(ch => ch.aggregated?.isRisingStar);
    }

    const sortBy = this.filters.sortBy;
    list.sort((a, b) => {
      switch (sortBy) {
        case 'score':
          return (b.aggregated?.maxScore || 0) - (a.aggregated?.maxScore || 0);
        case 'views':
          return (b.aggregated?.totalViews || 0) - (a.aggregated?.totalViews || 0);
        case 'ratio':
          return (b.aggregated?.bestVideo?.trendScore?.ratio || 0) - (a.aggregated?.bestVideo?.trendScore?.ratio || 0);
        case 'velocity':
          return (b.aggregated?.bestVideo?.trendScore?.velocity || 0) - (a.aggregated?.bestVideo?.trendScore?.velocity || 0);
        case 'subs_asc':
          return (parseInt(a.channelInfo.subscriberCount) || 0) - (parseInt(b.channelInfo.subscriberCount) || 0);
        default:
          return 0;
      }
    });

    this.filteredChannels = list;
    this._renderCards();
  }

  _renderCards() {
    const grid = this.els.cardGrid;
    grid.innerHTML = '';

    if (this.filteredChannels.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🔍</div>
          <p>결과가 없습니다.<br>다른 키워드나 필터를 시도해보세요.</p>
        </div>
      `;
      this.els.resultCount.textContent = '';
      return;
    }

    this.els.resultCount.textContent = `${this.filteredChannels.length}개 채널 발견`;

    this.filteredChannels.forEach((ch, idx) => {
      const card = this._createCard(ch, idx + 1);
      grid.appendChild(card);
    });
  }

  _createCard(ch, rank) {
    const { channelInfo, aggregated, videos } = ch;
    const bestVideo = aggregated?.bestVideo;
    const score = aggregated?.maxScore || 0;
    const isRising = aggregated?.isRisingStar;

    const subs = this._formatNumber(channelInfo.subscriberCount);
    const views = this._formatNumber(aggregated?.totalViews);
    const ratio = bestVideo?.trendScore?.ratio || 0;
    const velocity = bestVideo?.trendScore?.velocity || 0;
    const engagement = bestVideo?.trendScore?.engagement || 0;

    const scoreBar = Math.min(100, Math.round(score));
    const scoreColor = score >= 70 ? '#ff4d4d' : score >= 40 ? '#ff9500' : '#4caf50';

    const countryFlag = this._countryToFlag(channelInfo.country);

    const card = document.createElement('div');
    card.className = `channel-card${isRising ? ' rising-star' : ''}`;
    card.style.animationDelay = `${(rank - 1) * 0.05}s`;

    card.innerHTML = `
      ${isRising ? '<div class="rising-badge">🌟 라이징스타</div>' : ''}
      <div class="card-rank">#${rank}</div>

      <div class="card-header">
        <a href="https://www.youtube.com/channel/${channelInfo.channelId}" target="_blank" rel="noopener">
          <img class="channel-avatar" src="${channelInfo.thumbnail || 'https://via.placeholder.com/80'}" 
               alt="${channelInfo.title}" onerror="this.src='https://via.placeholder.com/80'">
        </a>
        <div class="channel-meta">
          <a class="channel-name" href="https://www.youtube.com/channel/${channelInfo.channelId}" target="_blank" rel="noopener">
            ${channelInfo.title} ${countryFlag}
          </a>
          <div class="channel-subs">구독자 ${subs}명</div>
          <div class="channel-views-total">총 조회수 ${views}회 (최근 ${this.filters.daysBack}일)</div>
        </div>
      </div>

      ${bestVideo?.thumbnail ? `
      <a href="https://www.youtube.com/watch?v=${bestVideo.videoId}" target="_blank" rel="noopener" class="best-video-link">
        <div class="video-thumbnail-wrap">
          <img class="video-thumbnail" src="${bestVideo.thumbnail}" alt="${bestVideo.title}" 
               onerror="this.style.display='none'">
          <div class="play-overlay">▶</div>
        </div>
        <div class="video-title">${bestVideo.title}</div>
      </a>
      ` : ''}

      <div class="score-section">
        <div class="score-label">
          <span>트렌드 스코어</span>
          <span class="score-val" style="color:${scoreColor}">${score.toFixed(1)}</span>
        </div>
        <div class="score-bar-bg">
          <div class="score-bar-fill" style="width:${scoreBar}%;background:${scoreColor}"></div>
        </div>
      </div>

      <div class="metrics-grid">
        <div class="metric">
          <div class="metric-val">${ratio.toFixed(1)}x</div>
          <div class="metric-label">조회/구독 비율</div>
        </div>
        <div class="metric">
          <div class="metric-val">${this._formatNumber(velocity)}</div>
          <div class="metric-label">시간당 조회수</div>
        </div>
        <div class="metric">
          <div class="metric-val">${engagement}%</div>
          <div class="metric-label">참여율</div>
        </div>
        <div class="metric">
          <div class="metric-val">${videos.length}</div>
          <div class="metric-label">발견된 영상</div>
        </div>
      </div>
    `;

    return card;
  }

  _formatNumber(n) {
    const num = parseInt(n) || 0;
    if (num >= 100_000_000) return (num / 100_000_000).toFixed(1) + '억';
    if (num >= 10_000) return (num / 10_000).toFixed(1) + '만';
    if (num >= 1_000) return (num / 1_000).toFixed(1) + '천';
    return num.toLocaleString();
  }

  _countryToFlag(countryCode) {
    if (!countryCode) return '';
    try {
      return countryCode
        .toUpperCase()
        .replace(/./g, char => String.fromCodePoint(char.charCodeAt(0) + 127397));
    } catch {
      return '';
    }
  }

  _setLoading(val) {
    this.isLoading = val;
    this.els.loadingOverlay.classList.toggle('active', val);
    this.els.searchBtn.disabled = val;
  }

  _showError(msg) {
    this.els.errorMsg.textContent = msg;
    this.els.errorBanner.classList.add('active');
  }

  _hideError() {
    this.els.errorBanner.classList.remove('active');
  }

  _showToast(msg) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }
}

// Bootstrap
window.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
