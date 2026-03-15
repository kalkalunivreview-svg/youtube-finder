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

// ══════════════════════════════════════════════
// Downloader - 영상 다운로드 탭 로직
// ══════════════════════════════════════════════
class Downloader {
  constructor() {
    this.SERVER = 'http://localhost:8765';
    this.isLoading = false;
    this.currentInfo = null;
    this._initDOM();
    this._bindEvents();
    this._pollServerStatus();
  }

  _initDOM() {
    this.els = {
      urlInput:      document.getElementById('dl-url-input'),
      infoBtn:       document.getElementById('dl-info-btn'),
      infoCard:      document.getElementById('dl-info-card'),
      thumbnail:     document.getElementById('dl-thumbnail'),
      title:         document.getElementById('dl-title'),
      uploader:      document.getElementById('dl-uploader'),
      platformBadge: document.getElementById('dl-platform-badge'),
      formatSelect:  document.getElementById('dl-format-select'),
      downloadBtn:   document.getElementById('dl-download-btn'),
      progress:      document.getElementById('dl-progress'),
      errorBanner:   document.getElementById('dl-error-banner'),
      errorMsg:      document.getElementById('dl-error-msg'),
      serverWarn:    document.getElementById('dl-server-warn'),
      serverPathHint:document.getElementById('server-path-hint'),
      statusDot:     document.getElementById('status-dot'),
      statusLabel:   document.getElementById('status-label'),
    };

    // Fill in path hint for the server warn block
    if (this.els.serverPathHint) {
      this.els.serverPathHint.textContent = '~/Library/CloudStorage/…/youtubefider';
    }
  }

  _bindEvents() {
    this.els.infoBtn.addEventListener('click', () => this._fetchInfo());
    this.els.urlInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') this._fetchInfo();
    });
    this.els.downloadBtn.addEventListener('click', () => this._download());
  }

  // ── Server health polling ──────────────────────────────────────────
  _pollServerStatus() {
    const check = async () => {
      try {
        const res = await fetch(`${this.SERVER}/api/health`, { signal: AbortSignal.timeout(2000) });
        const online = res.ok;
        this._setServerStatus(online);
      } catch {
        this._setServerStatus(false);
      }
    };
    check();
    setInterval(check, 5000); // check every 5s
  }

  _setServerStatus(online) {
    const dot   = this.els.statusDot;
    const label = this.els.statusLabel;
    const warn  = this.els.serverWarn;

    if (online) {
      dot.className = 'status-dot online';
      label.textContent = '서버 실행 중';
      if (warn) warn.hidden = true;
    } else {
      dot.className = 'status-dot offline';
      label.textContent = '서버 꺼짐';
      if (warn) warn.hidden = false;
      this.els.infoCard.hidden = true;
    }
  }

  // ── Fetch video info ───────────────────────────────────────────────
  async _fetchInfo() {
    const url = this.els.urlInput.value.trim();
    if (!url) return;
    if (this.isLoading) return;

    this._showError(null);
    this.els.infoCard.hidden = true;
    this._setLoading(true, 'info');

    try {
      const res = await fetch(`${this.SERVER}/api/info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '오류 발생');

      this.currentInfo = { url, ...data };
      this._renderInfoCard(data);
    } catch (err) {
      if (err.name === 'TypeError') {
        this._showError('서버에 연결할 수 없어요. start_server.sh를 실행했는지 확인하세요.');
      } else {
        this._showError(err.message);
      }
    } finally {
      this._setLoading(false, 'info');
    }
  }

  _renderInfoCard(info) {
    this.els.thumbnail.src = info.thumbnail || '';
    this.els.title.textContent = info.title || '제목 없음';
    this.els.uploader.textContent = `👤 ${info.uploader || '업로더 불명'}`;

    const platformEmoji = {
      youtube: '▶ YouTube', instagram: '📷 Instagram',
      tiktok: '🎵 TikTok', xiaohongshu: '📕 샤오홍슈',
      twitter: '𝕏 Twitter/X', facebook: 'Facebook',
    };
    this.els.platformBadge.textContent = platformEmoji[info.platform] || info.platform;

    // Populate formats
    const sel = this.els.formatSelect;
    sel.innerHTML = '';
    (info.formats || [{ format_id: '', label: '최고 화질 (기본)', ext: 'mp4' }]).forEach(f => {
      const opt = document.createElement('option');
      opt.value = f.format_id;
      opt.textContent = f.label;
      sel.appendChild(opt);
    });

    this.els.infoCard.hidden = false;
    this.els.serverWarn.hidden = true;
  }

  // ── Download ───────────────────────────────────────────────────────
  async _download() {
    if (!this.currentInfo) return;
    if (this.isLoading) return;

    const formatId = this.els.formatSelect.value;
    this._showError(null);
    this._setLoading(true, 'download');

    try {
      const res = await fetch(`${this.SERVER}/api/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: this.currentInfo.url, format_id: formatId }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `다운로드 실패 (${res.status})`);
      }

      // Trigger browser file download
      const blob = await res.blob();
      const contentDisposition = res.headers.get('Content-Disposition') || '';
      const match = contentDisposition.match(/filename="?([^"]+)"?/);
      const filename = match ? decodeURIComponent(match[1]) : 'video.mp4';

      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);

      this._showToast('다운로드 완료 ✓');
    } catch (err) {
      this._showError(err.message);
    } finally {
      this._setLoading(false, 'download');
    }
  }

  _setLoading(val, type) {
    this.isLoading = val;
    this.els.infoBtn.disabled = val;
    this.els.downloadBtn.disabled = val;
    this.els.progress.hidden = !(val && type === 'download');
    if (val && type === 'download') this.els.infoCard.hidden = true;
    if (!val && this.currentInfo)  this.els.infoCard.hidden = false;
  }

  _showError(msg) {
    if (msg) {
      this.els.errorMsg.textContent = msg;
      this.els.errorBanner.hidden = false;
    } else {
      this.els.errorBanner.hidden = true;
    }
  }

  _showToast(msg) {
    window.app?._showToast(msg);
  }
}

// ══════════════════════════════════════════════
// Tab switching
// ══════════════════════════════════════════════
function initTabs() {
  const tabFinder     = document.getElementById('tab-finder');
  const tabDownloader = document.getElementById('tab-downloader');
  const panelFinder   = document.getElementById('panel-finder') || document.querySelector('.app-wrapper');
  const panelDl       = document.getElementById('panel-downloader');

  // Wrap the finder content in a panel if not already done
  // (index.html already has panel-finder via the app-wrapper wrapping)

  tabFinder.addEventListener('click', () => {
    tabFinder.classList.add('active');
    tabDownloader.classList.remove('active');
    tabFinder.setAttribute('aria-selected', 'true');
    tabDownloader.setAttribute('aria-selected', 'false');
    // show finder, hide downloader
    document.querySelectorAll('.search-section, .filter-panel, .result-info, #card-grid, #error-banner')
      .forEach(el => el.hidden = false);
    panelDl.hidden = true;
  });

  tabDownloader.addEventListener('click', () => {
    tabDownloader.classList.add('active');
    tabFinder.classList.remove('active');
    tabDownloader.setAttribute('aria-selected', 'true');
    tabFinder.setAttribute('aria-selected', 'false');
    // hide finder panels, show downloader
    document.querySelectorAll('.search-section, .filter-panel, .result-info, #card-grid, #error-banner')
      .forEach(el => el.hidden = true);
    panelDl.hidden = false;
  });
}

// Bootstrap
window.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
  window.downloader = new Downloader();
  initTabs();
});
