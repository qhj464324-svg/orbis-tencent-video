// 腾讯视频 Orbis 0.1 视频连接器。
// 仅使用标准 ECMAScript 与宿主注入的 host.* 能力；不依赖 Node / DOM / 第三方库。
// 搜索、详情、选集、播放地址与弹幕走公开接口；观看历史与进度同步需要用户登录（WebView Cookie）。
/** @param {import('../../sdk/fanfan.d.ts').Host} host */
export default function createPlugin(host) {
  const VQQ = 'https://v.qq.com';
  const PBACCESS = 'https://pbaccess.video.qq.com';
  const H5VV = 'https://h5vv6.video.qq.com';
  const DM = 'https://dm.video.qq.com';
  const VIP_API = 'https://vip.video.qq.com';
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const APP_VER = '3.5.57';
  const PLATFORM = '10901';
  const SEARCH_PAGE_SIZE = 30;
  const CHANNEL_PAGE_URL = PBACCESS + '/trpc.vector_layout.page_view.PageService/getPage?video_appid=3000010&vversion_platform=2';
  const DEFAULT_CHANNEL = '100101';
  const CHANNEL_IDS = new Set(['100101', '100113', '100173', '100109', '100119', '100105', '100150', '120188']);
  // h5vv6 getvinfo 的 cKey 签名参数（与公开网页播放器一致）。
  const CKEY_KEY_HEX = '4f6bdaa39e2f8cb07f5e722d9edef314';
  const CKEY_IV_HEX = '01504af356e619cf2e42bba68c3f70f9';
  // 历史记录写接口的公开请求头（网页历史页同款）。
  const HISTORY_APPID = '3000010';
  const HISTORY_WEB_APPID = '1200022';
  const HISTORY_VERSION = '8.2.95';
  const HISTORY_HEAD = '{"history_head": "appid=web_attent&appkey=7ed56d5d-3088-48b4-b2d2-15075bf289ef"}';
  const HISTORY_UNION_REQ = [
    {table_id: 2003, fields: {episode_updated: '', last_period: '', uni_imgtag: '', last_update_time: '', content_form_id: '', type: ''}},
    {table_id: 2010, fields: {playing_status: ''}},
    {table_id: 2001, fields: {duration: '', uni_imgtag: ''}},
    {table_id: 1006, fields: {video_duration: ''}},
  ];
  const RPC_HEADERS = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Origin': VQQ,
    'Referer': VQQ + '/',
    'User-Agent': UA,
  };
  const QUALITY_LABELS = {
    suhd: '臻彩MAX 4K', uhd: '4K 超高清', hdr10: 'HDR10', fhd: '1080P 蓝光',
    shd: '720P 高清', hd: '480P 标清', msd: '标清', sd: '270P 流畅', ld: '低清',
  };
  const LANGUAGE_LABELS = {
    'zh': '中文', 'zh-cn': '简体中文', 'zh-hans': '简体中文', 'zh-tw': '繁体中文', 'zh-hant': '繁体中文',
    'zh-hk': '繁体中文', 'en': 'English', 'ja': '日本語', 'ko': '한국어',
  };

  // ---------- 文本、ID 与 URL ----------

  function cleanText(value, max = 65536) {
    if (typeof value !== 'string') return '';
    const text = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/\r\n?/g, '\n').trim();
    return text.length > max ? text.slice(0, max) : text;
  }

  function oneLine(value, max = 1024) {
    const text = cleanText(value, 4096).replace(/\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max) : text;
  }

  function stripTags(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/<[^>]{0,200}>/g, '').replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
  }

  function hostOf(url) {
    const m = /^https:\/\/([^/?#]+)/i.exec(url);
    return m ? m[1].toLowerCase() : '';
  }

  function allowedHost(host) {
    if (!host || host.includes('@') || host.includes(':')) return false;
    return host === 'v.qq.com' || host.endsWith('.v.qq.com')
      || host.endsWith('.tc.qq.com') || host.endsWith('.smtcdns.com')
      || host.endsWith('.gtimg.com') || host.endsWith('.gtimg.cn')
      || host.endsWith('.qpic.cn');
  }

  function httpsUrl(raw) {
    if (typeof raw !== 'string') return '';
    let url = raw.trim();
    if (!url) return '';
    if (url.startsWith('//')) url = 'https:' + url;
    else if (/^http:\/\//i.test(url)) url = 'https://' + url.slice(7);
    if (!/^https:\/\//i.test(url)) return '';
    if (/[\x00-\x20\x7f\\]/.test(url)) return '';
    if (!allowedHost(hostOf(url))) return '';
    return url;
  }

  function imageUrl(raw) {
    const url = httpsUrl(raw);
    return url || '';
  }

  function stringList(value, maxItems = 100, maxLen = 200) {
    if (!Array.isArray(value)) return [];
    const out = [];
    const seen = new Set();
    for (const item of value) {
      const name = oneLine(stripTags(item), maxLen);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push(name);
      if (out.length >= maxItems) break;
    }
    return out;
  }

  function safeToken(raw, label, min = 6, max = 40) {
    if (typeof raw !== 'string') throw host.error('BAD_INPUT', label + '格式无效');
    const value = raw.trim();
    if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length < min || value.length > max) {
      throw host.error('BAD_INPUT', label + '格式无效：' + oneLine(raw, 40));
    }
    return value;
  }

  function splitItemId(itemId) {
    if (typeof itemId !== 'string' || !itemId.trim() || itemId.length > 2048 || /[\x00-\x1f\x7f]/.test(itemId)) {
      throw host.error('BAD_INPUT', '缺少有效的作品标识');
    }
    const raw = itemId.trim();
    if (raw.startsWith('vid:')) {
      return {kind: 'video', itemId: raw, cid: '', vid: safeToken(raw.slice(4), '视频标识')};
    }
    return {kind: 'cover', itemId: raw, cid: safeToken(raw, '作品标识'), vid: ''};
  }

  function chapterVid(raw) {
    let value = typeof raw === 'string' ? raw.trim() : '';
    if (value.startsWith('vid:')) value = value.slice(4);
    return safeToken(value, '剧集标识');
  }

  function pageNumber(value) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 1000000) {
      throw host.error('BAD_INPUT', '页码必须是从 1 开始的整数');
    }
    return value;
  }

  function positiveInt(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  }

  function nonNegativeNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function compactError(err) {
    const message = err && typeof err.message === 'string' ? err.message : String(err || '未知错误');
    return oneLine(message, 200);
  }

  // ---------- 请求与响应 ----------

  function assertHttp(response, label) {
    const status = response && response.status;
    if (status === 401) throw host.error('AUTH_REQUIRED', label + '需要先登录');
    if (status === 403) throw host.error('ACCESS_DENIED', label + '拒绝访问（HTTP 403）');
    if (status === 404) throw host.error('NOT_FOUND', label + '不存在（HTTP 404）');
    if (status === 429) throw host.error('RATE_LIMITED', label + '请求过于频繁，请稍后再试');
    if (!Number.isFinite(status) || status < 200 || status >= 300) {
      throw host.error('HTTP_ERROR', label + '暂时不可用（HTTP ' + (Number.isFinite(status) ? status : '未知') + '）');
    }
  }

  function parseJsonBody(response, label) {
    try {
      return JSON.parse(response.body);
    } catch {
      throw host.error('PARSE_ERROR', label + '返回格式异常');
    }
  }

  async function requestText(url, options, label) {
    let response;
    try {
      response = await host.request({url, method: 'GET', ...options});
    } catch (err) {
      if (err && err.code) throw err;
      throw host.error('NETWORK_ERROR', label + '网络请求失败');
    }
    assertHttp(response, label);
    return response;
  }

  async function postRpcJson(url, body, label) {
    let response;
    try {
      response = await host.request({
        url, method: 'POST', headers: RPC_HEADERS, body: JSON.stringify(body),
      });
    } catch (err) {
      if (err && err.code) throw err;
      throw host.error('NETWORK_ERROR', label + '网络请求失败');
    }
    assertHttp(response, label);
    const root = parseJsonBody(response, label);
    if (!root || typeof root !== 'object') throw host.error('PARSE_ERROR', label + '返回格式异常');
    const ret = Number(root.ret);
    if (ret !== 0) {
      throw host.error('HTTP_ERROR', label + '返回错误（ret=' + (Number.isFinite(ret) ? ret : '未知') + '）');
    }
    return root.data || {};
  }

  function pageDataPath() {
    return PBACCESS + '/trpc.universal_backend_service.page_server_rpc.PageServer/GetPageData?video_appid=3000010&vplatform=2';
  }

  async function getPageData(pageParams) {
    return postRpcJson(pageDataPath(), {page_params: pageParams, has_cache: 1}, '腾讯视频内容接口');
  }

  // ---------- 搜索 ----------

  async function searchRaw(query, page) {
    const data = await postRpcJson(
      PBACCESS + '/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch?vplatform=2',
      {
        version: '25071701', clientType: 1, query, pagenum: page - 1, pagesize: SEARCH_PAGE_SIZE,
        isPrefetch: true, extraInfo: {multi_terminal_pc: '1'},
      },
      '腾讯视频搜索接口'
    );
    const errcode = Number(data.errcode);
    if (Number.isFinite(errcode) && errcode !== 0) {
      throw host.error('HTTP_ERROR', '腾讯视频搜索接口返回错误（errcode=' + errcode + '）');
    }
    const out = [];
    const append = (list) => {
      if (Array.isArray(list)) for (const item of list) out.push(item);
    };
    append(data && data.normalList && data.normalList.itemList);
    const boxes = data && Array.isArray(data.areaBoxList) ? data.areaBoxList : [];
    for (const box of boxes) {
      if (box && typeof box === 'object') append(box.itemList);
    }
    return out;
  }

  function isClipTitle(title) {
    return /解说|解读|盘点|混剪|速看|一口气|影评|吐槽|拆解|解析|预告|花絮|片花|片段|看点|路透|幕后|采访|特辑|彩蛋|先导|定档|官宣|物料|直拍|reaction|纯享|精彩cut|名场面|原型|看懂|读懂|带你|冷知识|未解之谜|人物志|故事会|故事|真实|伏笔|揭秘|为什么|是怎么|深度|精讲|有声|细说|扒一扒|抢先看|那些事|那些事儿|内幕|真相|谜团/i
      .test(title || '');
  }

  function cacheKeyForItem(itemId) {
    return 'tvc:item:' + itemId;
  }

  async function cacheItem(itemId, payload) {
    try {
      await host.cache.set(cacheKeyForItem(itemId), JSON.stringify(payload), {ttlMs: 3600000});
    } catch {
      // 缓存失败不影响主流程。
    }
  }

  async function readCachedItem(itemId) {
    try {
      const raw = await host.cache.get(cacheKeyForItem(itemId));
      if (typeof raw !== 'string' || !raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    }
  }

  function isExternalOnlyCover(info) {
    const sites = [];
    for (const key of ['episodeSites', 'playSites']) {
      const list = info && Array.isArray(info[key]) ? info[key] : [];
      for (const site of list) {
        if (site && typeof site === 'object') sites.push(site);
      }
    }
    if (!sites.length) return false; // 没有平台信息时不武断过滤
    return !sites.some((site) => site.enName === 'qq' || site.showName === '腾讯视频');
  }

  function mapSearchItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const doc = raw.doc && typeof raw.doc === 'object' ? raw.doc : null;
    const info = raw.videoInfo && typeof raw.videoInfo === 'object' ? raw.videoInfo : null;
    if (!doc || !info) return null;
    const rawId = typeof doc.id === 'string' ? doc.id.trim() : '';
    if (!rawId || !/^[A-Za-z0-9_-]{6,40}$/.test(rawId)) return null;
    const dataType = Number(doc.dataType);
    let kind; let id; let url;
    if (dataType === 2) {
      kind = 'cover'; id = rawId; url = VQQ + '/x/cover/' + rawId + '.html';
    } else if (dataType === 1) {
      kind = 'video'; id = 'vid:' + rawId; url = VQQ + '/x/page/' + rawId + '.html';
    } else {
      return null;
    }
    const title = oneLine(stripTags(info.title || info.subTitle || ''), 200);
    if (!title) return null;
    const year = positiveInt(info.year);
    const typeName = oneLine(info.typeName || '', 32);
    const area = oneLine(info.area || '', 32);
    const directors = stringList(info.directors, 30, 80);
    const actors = stringList(info.actors, 60, 80);
    const cover = imageUrl(info.imgUrl);
    const description = cleanText(stripTags(info.descrip || ''), 8192);
    const tags = [];
    for (const value of [typeName, area, year ? String(year) : '']) {
      if (value && !tags.includes(value) && value.length <= 64) tags.push(value);
    }
    const metadata = {};
    if (typeName) metadata.typeName = typeName;
    if (year) metadata.year = String(year);
    if (area) metadata.area = area;
    if (actors.length) metadata.cast = actors.slice(0, 12);
    const epSites = Array.isArray(info.episodeSites) ? info.episodeSites : [];
    let totalEpisode = null;
    if (epSites.length && epSites[0] && typeof epSites[0] === 'object') {
      totalEpisode = positiveInt(epSites[0].totalEpisode);
    }
    if (!totalEpisode && info.subjectDoc && typeof info.subjectDoc === 'object') {
      totalEpisode = positiveInt(info.subjectDoc.videoNum);
    }
    const item = {id, title, url};
    if (cover) item.cover = {url: cover};
    if (description) item.description = description;
    if (directors.length) item.authors = directors;
    if (actors.length) item.credits = {cast: actors.map((name) => ({name}))};
    if (directors.length) item.credits = {...(item.credits || {}), crew: directors.map((name) => ({name, job: '导演'}))};
    if (tags.length) item.tags = tags;
    if (Object.keys(metadata).length) item.metadata = metadata;
    if (kind === 'cover' && totalEpisode) item.chapterCount = totalEpisode;
    return {
      item, kind, rawId, title, info, year, cover, description, directors, actors, tags, metadata,
      totalEpisode, episodeSites: epSites, externalOnly: kind === 'cover' && isExternalOnlyCover(info),
    };
  }

  function compactTitle(text) {
    return String(text || '').toLowerCase()
      .replace(/[\s《》〈〉「」『』:：·•\-_—,.!?！？、'"“”‘’()（）\[\]【】]/g, '');
  }

  function matchesQuery(title, query) {
    const t = compactTitle(title);
    const q = compactTitle(query);
    if (!t || !q) return false;
    return t.includes(q) || (t.length >= 2 && q.includes(t));
  }

  function cachePayload(mapped) {
    return {
      item: mapped.item, kind: mapped.kind, rawId: mapped.rawId,
      title: mapped.title, cover: mapped.cover, description: mapped.description,
      directors: mapped.directors, actors: mapped.actors, tags: mapped.tags, metadata: mapped.metadata,
      totalEpisode: mapped.totalEpisode,
    };
  }

  // ---------- 发现页（频道推荐流） ----------

  function channelIdFromSettings(settings) {
    const raw = settings && typeof settings === 'object' && typeof settings.homeChannel === 'string'
      ? settings.homeChannel.trim() : '';
    return CHANNEL_IDS.has(raw) ? raw : DEFAULT_CHANNEL;
  }

  async function requestChannelPage(channelId, pageContext) {
    const data = await postRpcJson(CHANNEL_PAGE_URL, {
      page_params: {page_id: channelId, page_type: 'channel', scene: 'channel', new_mark_label_enabled: '1'},
      page_context: pageContext || null,
      page_bypass_params: {
        params: {platform_id: 2, caller_id: 3000010, data_mode: 'default', user_mode: 'default', specified_strategy: ''},
        scene: 'channel', app_version: '', abtest_bypass_id: '',
      },
    }, '腾讯视频发现页');
    return data && typeof data === 'object' ? data : {};
  }

  function channelActors(raw) {
    if (typeof raw !== 'string' || !raw) return [];
    const names = [];
    const seen = new Set();
    const re = /actor_name\s*:\s*"([^"]{1,60})"/g;
    let match;
    while ((match = re.exec(raw)) && names.length < 12) {
      const name = oneLine(match[1], 60);
      if (name && !seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
    return names;
  }

  function channelEntry(node) {
    const title = oneLine(stripTags(node.title_pc || node.title || node.mz_title || ''), 200);
    if (!title) return null;
    const cidRaw = typeof node.cid === 'string' ? node.cid.trim() : '';
    const vidRaw = typeof node.vid === 'string' ? node.vid.trim()
      : (typeof node.window_vid === 'string' ? node.window_vid.trim() : '');
    let kind; let id; let url; let rawId;
    if (/^[A-Za-z0-9_-]{6,40}$/.test(cidRaw)) {
      kind = 'cover'; rawId = cidRaw; id = cidRaw; url = VQQ + '/x/cover/' + cidRaw + '.html';
    } else if (/^[A-Za-z0-9_-]{6,40}$/.test(vidRaw)) {
      kind = 'video'; rawId = vidRaw; id = 'vid:' + vidRaw; url = VQQ + '/x/page/' + vidRaw + '.html';
    } else {
      return null;
    }
    const cover = imageUrl(node.ready_image_url || node.pic_1080x607 || node.image_url
      || node.pic_750x422 || node.pic_276x386 || node.image_url_vertical || '');
    const description = cleanText(stripTags(node.rec_normal_reason || node.stitle_pc || node.material_video_subtitle || ''), 1000);
    const genreRaw = Array.isArray(node.main_genres) ? node.main_genres.join('/') : (node.main_genres || node.main_genre);
    const genre = oneLine(genreRaw || '', 64);
    const area = oneLine(node.area_name || node.areaName || '', 32);
    const actors = channelActors(node.label_info);
    const tags = [];
    for (const tag of [genre, area]) {
      if (tag && !tags.includes(tag) && tag.length <= 64 && tags.length < 16) tags.push(tag);
    }
    const metadata = {};
    if (area) metadata.area = area;
    if (genre) metadata.genre = genre;
    if (node.type != null && node.type !== '') metadata.typeCode = String(node.type);
    if (node.episode_updated) metadata.episodeUpdated = oneLine(node.episode_updated, 64);
    const item = {id, title, url};
    if (cover) item.cover = {url: cover};
    if (description) item.description = description;
    if (actors.length) {
      item.authors = actors;
      item.credits = {cast: actors.map((name) => ({name}))};
    }
    if (tags.length) item.tags = tags;
    if (Object.keys(metadata).length) item.metadata = metadata;
    return {item, kind, rawId};
  }

  function channelItems(data) {
    const items = [];
    const seen = new Set();
    const stack = [data];
    let visited = 0;
    while (stack.length && visited < 5000 && items.length < 1000) {
      const node = stack.pop();
      visited += 1;
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node)) {
        for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
        continue;
      }
      const mapped = channelEntry(node);
      if (mapped && !seen.has(mapped.item.id)) {
        seen.add(mapped.item.id);
        items.push(mapped);
      }
      const keys = Object.keys(node);
      for (let i = keys.length - 1; i >= 0; i--) {
        const value = node[keys[i]];
        if (value && typeof value === 'object') stack.push(value);
      }
    }
    return items;
  }

  async function latest(input) {
    const page = pageNumber(input && input.page);
    const settings = input && input.settings && typeof input.settings === 'object' ? input.settings : {};
    const channelId = channelIdFromSettings(settings);
    let context = null;
    let data = null;
    for (let current = 1; current <= page; current++) {
      data = await requestChannelPage(channelId, context);
      if (current === page) break;
      const next = data ? data.page_context : null;
      if (!data || !data.has_next_page || !next || (typeof next !== 'object' && typeof next !== 'string')) {
        return {items: [], nextPage: null};
      }
      context = next;
    }
    const found = channelItems(data || {});
    const items = [];
    for (const row of found) {
      items.push(row.item);
      await cacheItem(row.item.id, {
        item: row.item, kind: row.kind, rawId: row.rawId, title: row.item.title,
        cover: row.item.cover ? row.item.cover.url : '', description: row.item.description || '',
        directors: [], actors: row.item.authors || [], tags: row.item.tags || [], metadata: row.item.metadata || {},
      });
    }
    const nextPage = found.length > 0 && data && data.has_next_page && data.page_context ? page + 1 : null;
    return {items, nextPage};
  }

  // ---------- 详情 ----------

  function introFromPageData(data) {
    const modules = [];
    for (const box of (data.module_list_datas || [])) {
      if (!box || !Array.isArray(box.module_datas)) continue;
      for (const mod of box.module_datas) {
        if (mod && mod.module_params && typeof mod.module_params === 'object') modules.push(mod);
      }
    }
    let best = null;
    for (const mod of modules) {
      const mp = mod.module_params || {};
      const lists = mod.item_data_lists && Array.isArray(mod.item_data_lists.item_datas)
        ? mod.item_data_lists.item_datas : [];
      for (const entry of lists) {
        if (!entry || !entry.item_params || typeof entry.item_params !== 'object') continue;
        const ip = entry.item_params;
        let score = 0;
        if (ip.cover_description) score += 4;
        if (ip.episode_all) score += 2;
        if (ip.title) score += 1;
        if (ip.main_genres || ip.short_description || ip.video_description) score += 1;
        if (!best || score > best.score) {
          best = {score, ip, modTitle: oneLine(mp.mod_title || '', 200), stars: starsFrom(entry)};
        }
      }
    }
    return best;
  }

  function starsFrom(entry) {
    const raw = entry && entry.sub_items && entry.sub_items.star_list
      ? entry.sub_items.star_list.item_datas : null;
    if (!Array.isArray(raw)) return [];
    const names = [];
    const seen = new Set();
    for (const node of raw) {
      const name = oneLine(node && node.item_params ? node.item_params.name : '', 80);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
      if (names.length >= 60) break;
    }
    return names;
  }

  function metadataFromIntro(ip) {
    const metadata = {};
    if (ip.type != null && ip.type !== '') metadata.typeCode = String(ip.type);
    if (ip.year != null && ip.year !== '') metadata.year = String(ip.year);
    if (ip.area_name) metadata.area = oneLine(ip.area_name, 64);
    if (ip.main_genres) metadata.genres = oneLine(ip.main_genres, 120);
    if (ip.episode_all) metadata.episodeAll = String(ip.episode_all);
    if (ip.tag_text) metadata.tag = oneLine(ip.tag_text, 40);
    if (ip.hot_num) metadata.hot = oneLine(ip.hot_num, 40);
    return metadata;
  }

  function tagsFromIntro(ip) {
    const tags = [];
    const add = (value) => {
      const text = oneLine(value, 64);
      if (text && !tags.includes(text) && tags.length < 16) tags.push(text);
    };
    add(ip.main_genres);
    add(ip.sub_genre);
    add(ip.area_name);
    for (const part of String(ip.tag_text || '').split(/[\s,，、/]+/)) add(part);
    return tags;
  }

  async function introFor(itemId, kind, cid, vid) {
    const data = await getPageData(kind === 'cover'
      ? {req_from: 'web', cid, vid: '', lid: '', page_type: 'detail_operation', page_id: 'detail_page_introduction'}
      : {req_from: 'web', cid: '', vid, lid: '', page_type: 'detail_operation', page_id: 'detail_page_introduction'});
    return introFromPageData(data);
  }

  async function detail(input) {
    const info = splitItemId(input && input.itemId);
    const cached = await readCachedItem(info.itemId);
    let intro = null;
    try {
      intro = await introFor(info.itemId, info.kind, info.cid, info.vid);
    } catch (err) {
      if (!cached) throw err;
    }
    if (!intro && !cached) throw host.error('NOT_FOUND', '没有找到这个腾讯视频内容');
    const ip = intro ? intro.ip : {};
    const cachedItem = cached && cached.item ? cached.item : {};
    const cachedMeta = cached && cached.metadata ? cached.metadata : {};
    const title = info.kind === 'video'
      ? oneLine(cachedItem.title || ip.title || intro?.modTitle || '', 200)
      : oneLine(ip.title || cachedItem.title || intro?.modTitle || '', 200);
    if (!title) throw host.error('NOT_FOUND', '没有找到这个腾讯视频内容');
    const cover = info.kind === 'video'
      ? imageUrl(cached && cached.cover) || imageUrl(ip.new_pic_vt || ip.new_pic_hz)
      : imageUrl(ip.new_pic_vt || ip.new_pic_hz) || imageUrl(cached && cached.cover);
    const description = info.kind === 'video'
      ? cleanText(stripTags(ip.cover_description || ip.video_description || ip.short_description || (cached && cached.description) || ''), 65536)
      : cleanText(stripTags(ip.cover_description || (cached && cached.description) || ''), 65536);
    const directors = (cached && Array.isArray(cached.directors) ? cached.directors : []).slice(0, 30);
    const stars = intro && Array.isArray(intro.stars) ? intro.stars : [];
    const authors = directors.length ? directors : stars;
    const actors = stars.length ? stars : (cached && Array.isArray(cached.actors) ? cached.actors : []);
    const tags = tagsFromIntro(ip);
    for (const tag of (cached && Array.isArray(cached.tags) ? cached.tags : [])) {
      if (tag && !tags.includes(tag) && tags.length < 16 && tag.length <= 64) tags.push(tag);
    }
    const metadata = {...cachedMeta, ...metadataFromIntro(ip)};
    if (info.kind === 'video' && !metadata.typeName && cachedMeta.typeName) metadata.typeName = cachedMeta.typeName;
    const detailItem = {
      id: info.itemId, title, url: info.kind === 'cover'
        ? VQQ + '/x/cover/' + info.cid + '.html'
        : VQQ + '/x/page/' + info.vid + '.html',
      description, authors: authors.slice(0, 100),
    };
    if (cover) detailItem.cover = {url: cover};
    if (tags.length) detailItem.tags = tags;
    if (Object.keys(metadata).length) detailItem.metadata = metadata;
    const episodeAll = positiveInt(ip.episode_all);
    if (info.kind === 'cover' && episodeAll) detailItem.chapterCount = episodeAll;
    else if (info.kind === 'cover' && cachedItem.chapterCount) detailItem.chapterCount = cachedItem.chapterCount;
    if (actors.length) detailItem.credits = {cast: actors.map((name) => ({name}))};
    if (directors.length) detailItem.credits = {...(detailItem.credits || {}), crew: directors.map((name) => ({name, job: '导演'}))};
    return detailItem;
  }

  // ---------- 选集 ----------

  function episodeNumberFrom(ip) {
    for (const raw of [ip.title, ip.c_title_output]) {
      const text = String(raw == null ? '' : raw).trim();
      if (/^\d{1,5}$/.test(text)) return Number(text);
      const m = /第\s*(\d{1,5})\s*集/.exec(text);
      if (m) return Number(m[1]);
    }
    return null;
  }

  function mapEpisodeItem(ip) {
    if (!ip || typeof ip !== 'object') return null;
    const vidRaw = typeof ip.vid === 'string' ? ip.vid.trim() : '';
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(vidRaw)) return null;
    const number = episodeNumberFrom(ip);
    const title = oneLine(ip.play_title || ip.union_title || ip.title || (number ? '第' + number + '集' : '正片'), 300);
    const chapter = {id: vidRaw, title: title || '正片'};
    if (number !== null) chapter.episodeNumber = number;
    if (ip.episode_on_chapter) chapter.group = oneLine(ip.episode_on_chapter, 300);
    const duration = positiveInt(ip.duration);
    if (duration) chapter.durationMs = duration * 1000;
    const still = imageUrl(ip.image_url);
    if (still) chapter.cover = {url: still};
    if (ip.seo_desc) {
      const synopsis = cleanText(stripTags(ip.seo_desc), 16384);
      if (synopsis) chapter.synopsis = synopsis;
    }
    if (ip.publish_date) chapter.airDate = oneLine(ip.publish_date, 32);
    return {chapter, ip};
  }

  function isBonusEpisode(ip, title) {
    if (String(ip.is_trailer) === '1') return true;
    return /预告|花絮|特辑|彩蛋|先导|片花|番外|纯享|精彩看点|速看|解读|独家片段|MV/i.test(title || '');
  }

  function extractEpisodeModule(data) {
    for (const box of (data.module_list_datas || [])) {
      if (!box || !Array.isArray(box.module_datas)) continue;
      for (const mod of box.module_datas) {
        if (!mod || !mod.module_params) continue;
        const mp = mod.module_params;
        if (mp.page_id === 'vsite_episode_list' || Array.isArray(mod.item_data_lists?.item_datas)) {
          return {mp, mod};
        }
      }
    }
    return {mp: {}, mod: null};
  }

  function episodeTabs(mp) {
    if (!mp) return [];
    let tabs = mp.tabs;
    if (typeof tabs === 'string') {
      try { tabs = JSON.parse(tabs); } catch { tabs = []; }
    }
    if (!Array.isArray(tabs)) return [];
    return tabs.filter((tab) => tab && typeof tab.page_context === 'string' && tab.page_context);
  }

  function mapEpisodePage(data) {
    const {mp, mod} = extractEpisodeModule(data);
    const tabs = episodeTabs(mp);
    let nextContext = '';
    if (mp && typeof mp.next_page_context === 'string') nextContext = mp.next_page_context;
    const lists = mod && mod.item_data_lists && Array.isArray(mod.item_data_lists.item_datas)
      ? mod.item_data_lists.item_datas : [];
    const all = [];
    for (const entry of lists) {
      const mapped = mapEpisodeItem(entry && entry.item_params);
      if (mapped) all.push(mapped);
    }
    let chosen = all.filter((row) => !isBonusEpisode(row.ip, row.chapter.title));
    if (!chosen.length) chosen = all;
    const chapters = [];
    const seen = new Set();
    for (const row of chosen) {
      if (seen.has(row.chapter.id)) continue;
      seen.add(row.chapter.id);
      chapters.push(row.chapter);
      if (chapters.length >= 1000) break;
    }
    return {chapters, tabs, nextContext, rawCount: all.length};
  }

  async function requestEpisodePage(cid, pageContext) {
    return getPageData({
      req_from: 'web_vsite', page_id: 'vsite_episode_list', page_type: 'detail_operation',
      id_type: '1', page_size: '30', cid, vid: '', lid: '', page_num: '',
      page_context: pageContext || '', detail_page_type: '1',
    });
  }

  function episodeContextKey(cid) {
    return 'tvc:epsctx:' + cid;
  }

  async function readEpisodeContexts(cid) {
    try {
      const raw = await host.cache.get(episodeContextKey(cid));
      if (!raw) return {1: ''};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {1: ''};
      const map = {1: ''};
      for (const [key, value] of Object.entries(parsed)) {
        const n = Number(key);
        if (Number.isSafeInteger(n) && n >= 1 && n <= 500 && typeof value === 'string') map[n] = value;
      }
      return map;
    } catch {
      return {1: ''};
    }
  }

  async function saveEpisodeContexts(cid, map) {
    try {
      const limited = {};
      for (const [key, value] of Object.entries(map)) {
        if (Number(key) <= 200) limited[key] = value;
      }
      await host.cache.set(episodeContextKey(cid), JSON.stringify(limited), {ttlMs: 3600000});
    } catch {
      // 上下文缓存失败时仍可重新遍历获取。
    }
  }

  function recordEpisodeContexts(map, page, result) {
    if (result.tabs.length > 1) {
      for (let i = 1; i < result.tabs.length && i < 200; i++) {
        if (typeof result.tabs[i].page_context === 'string' && result.tabs[i].page_context) {
          map[i + 1] = result.tabs[i].page_context;
        }
      }
    }
    if (result.nextContext) map[page + 1] = result.nextContext;
  }

  async function fetchEpisodePage(cid, targetPage) {
    pageNumber(targetPage);
    const contexts = await readEpisodeContexts(cid);
    let page = typeof contexts[targetPage] === 'string' ? targetPage : 1;
    let result = null;
    while (page <= targetPage) {
      const context = contexts[page];
      if (typeof context !== 'string') {
        return {chapters: [], nextPage: null, rawCount: 0};
      }
      const data = await requestEpisodePage(cid, context);
      result = mapEpisodePage(data);
      contexts[page] = context;
      recordEpisodeContexts(contexts, page, result);
      if (page === targetPage) break;
      if (contexts[page + 1] === undefined) {
        return {chapters: [], nextPage: null, rawCount: 0};
      }
      page += 1;
    }
    await saveEpisodeContexts(cid, contexts);
    const more = contexts[targetPage + 1] !== undefined || result.tabs.length > targetPage || Boolean(result.nextContext);
    return {chapters: result.chapters, nextPage: more && result.chapters.length ? targetPage + 1 : null};
  }

  async function chapters(input) {
    const info = splitItemId(input && input.itemId);
    const page = pageNumber(input && input.page);
    if (info.kind === 'video') {
      if (page > 1) return {items: [], nextPage: null};
      const cached = await readCachedItem(info.itemId);
      const title = oneLine(cached?.item?.title || '', 300) || '正片';
      return {items: [{id: info.vid, title}], nextPage: null};
    }
    const result = await fetchEpisodePage(info.cid, page);
    return {items: result.chapters, nextPage: result.nextPage};
  }

  // ---------- 登录态、资料与历史 ----------

  function parseCookieHeader(header) {
    const map = {};
    if (typeof header !== 'string') return map;
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      if (!key) continue;
      map[key] = part.slice(idx + 1).trim();
    }
    return map;
  }

  async function readCookies() {
    try {
      return parseCookieHeader(await host.cookies.get(VQQ + '/'));
    } catch {
      return {};
    }
  }

  function isLoggedInCookies(cookies) {
    const candidates = ['vqq_vusession', 'v_vusession', 'vusession', 'vqq_vuserid', 'vuserid', 'v_vuserid', 'v_main_login', 'main_login'];
    return candidates.some((key) => typeof cookies[key] === 'string' && cookies[key].length > 0);
  }

  async function isLoggedIn() {
    return isLoggedInCookies(await readCookies());
  }

  async function loginUi() {
    return {
      webLoginUrl: VQQ + '/',
      webLoginDesktopUrl: VQQ + '/',
      captureWebCookies: true,
      cookieProbeUrls: [VQQ + '/'],
      tips: '在打开的腾讯视频页面使用 QQ 或微信登录（扫码/账号密码），登录成功后返回。登录态只保存在本机插件会话中；会员清晰度与完整观看记录以账号实际权限为准。',
    };
  }

  async function logout() {
    try {
      await host.cookies.clear();
    } catch {
      // 清空失败也返回结果，由宿主提示。
    }
    return {ok: true};
  }

  async function accountProfile() {
    const cookies = await readCookies();
    if (!isLoggedInCookies(cookies)) return {signedIn: false};
    const profile = {signedIn: true};
    const uid = cookies.vqq_vuserid || cookies.vuserid || cookies.v_vuserid || cookies.v_p_vuserid;
    if (uid) profile.handle = oneLine(String(uid), 64);
    try {
      const response = await host.request({
        url: VIP_API + '/rpc/trpc.query_vipinfo.vipinfo.QueryVipInfo/GetVipUserInfoH5',
        method: 'POST', headers: RPC_HEADERS,
        body: JSON.stringify({geticon: 1, viptype: 'svip', platform: 1000}),
      });
      if (response && response.status === 200 && response.body) {
        let root = null;
        try { root = JSON.parse(response.body); } catch { root = null; }
        const data = root && typeof root === 'object' ? (root.data || root) : null;
        if (data && typeof data === 'object') {
          const nick = data.nick || data.nickname || data.nick_name || data.user_name || data.name;
          if (typeof nick === 'string' && nick.trim()) profile.displayName = oneLine(nick, 100);
          const vip = Number(data.vip);
          const svip = Number(data.svip_info && data.svip_info.vip);
          const sports = Number(data.sports && data.sports.vip);
          if (Number.isFinite(vip) || Number.isFinite(svip) || Number.isFinite(sports)) {
            const labels = [];
            if (vip > 0) labels.push('VIP');
            if (svip > 0) labels.push('SVIP');
            if (sports > 0) labels.push('体育VIP');
            profile.vipActive = labels.length > 0;
            if (labels.length) profile.tierLabel = labels.join(' / ');
          }
          const expires = data.vip_expired_time || data.svip_expired_time || data.vip_expire_time;
          if (expires && (typeof expires === 'string' || typeof expires === 'number')) {
            profile.vipExpiresAt = oneLine(String(expires), 64);
          }
        }
      }
    } catch {
      // 会员信息接口失败不影响已登录状态判断。
    }
    return profile;
  }

  async function profile() {
    if (!(await isLoggedIn())) return {loggedIn: false};
    const rich = await accountProfile();
    const result = {loggedIn: true};
    if (rich.displayName) result.nickname = rich.displayName;
    return result;
  }

  async function historyPost(path, body) {
    const url = PBACCESS + '/trpc.video_history.interface_server.InterfaceService/' + path;
    const headers = {
      'Content-Type': 'application/json', 'Accept': 'application/json',
      'Origin': VQQ, 'Referer': VQQ + '/biu/u/history', 'User-Agent': UA,
    };
    const send = (extra) => host.request({
      url, method: 'POST', headers: extra ? {...headers, 'Trpc-Trans-Info': HISTORY_HEAD} : headers,
      body: JSON.stringify(body),
    });
    let response;
    try {
      response = await send(true);
    } catch (err) {
      if (err && err.code === 'PERMISSION_DENIED') {
        response = await send(false);
      } else {
        throw err;
      }
    }
    assertHttp(response, '腾讯视频账号服务');
    let root;
    try { root = JSON.parse(response.body); } catch {
      throw host.error('PARSE_ERROR', '腾讯视频账号服务返回格式异常');
    }
    if (!root || typeof root !== 'object') throw host.error('PARSE_ERROR', '腾讯视频账号服务返回格式异常');
    const ret = Number(root.ret);
    if (ret !== 0) {
      if (ret === 15006) throw host.error('AUTH_REQUIRED', '腾讯视频登录已失效，请重新登录');
      throw host.error('HTTP_ERROR', '腾讯视频账号服务返回错误（ret=' + (Number.isFinite(ret) ? ret : '未知') + '）');
    }
    return root.data && typeof root.data === 'object' ? root.data : root;
  }

  function mapHistoryRecord(record) {
    if (!record || typeof record !== 'object') return null;
    const msg = record.msg && typeof record.msg === 'object' ? record.msg : null;
    const poster = record.poster && typeof record.poster === 'object' ? record.poster : {};
    if (!msg) return null;
    const cid = typeof msg.cid === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(msg.cid.trim()) ? msg.cid.trim() : '';
    const vid = typeof msg.vid === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(msg.vid.trim()) ? msg.vid.trim() : '';
    if (!cid && !vid) return null;
    const id = cid || 'vid:' + vid;
    const title = oneLine(poster.series_title || poster.title || poster.content_title || '观看记录', 200);
    const item = {
      id, title, url: cid ? VQQ + '/x/cover/' + cid + '.html' : VQQ + '/x/page/' + vid + '.html',
    };
    const cover = imageUrl(poster.image_url);
    if (cover) item.cover = {url: cover};
    if (vid) item.metadata = {
      ...(cid ? {cid} : {}), vid,
      ...(poster.title ? {episodeTitle: oneLine(poster.title, 200)} : {}),
      ...(Number.isFinite(Number(msg.video_time)) ? {watchedSeconds: String(Math.max(0, Math.floor(Number(msg.video_time))))} : {}),
      ...(Number.isFinite(Number(poster.video_duration)) ? {durationSeconds: String(Math.max(0, Math.floor(Number(poster.video_duration))))} : {}),
    };
    if (Number.isFinite(Number(msg.view_date))) item.metadata.viewedAt = String(Math.floor(Number(msg.view_date)));
    if (msg.record_id) item.metadata.recordId = oneLine(String(msg.record_id), 120);
    if (poster.not_play_able) item.metadata.notPlayable = 'true';
    return item;
  }

  async function library(input) {
    const page = pageNumber(input && input.page);
    if (!(await isLoggedIn())) throw host.error('AUTH_REQUIRED', '请先登录腾讯视频账号查看观看历史');
    let context = {new_mark_label_enabled: '1', page_size: '30'};
    let target = null;
    for (let current = 1; current <= page; current++) {
      const data = await historyPost('GetList?video_appid=' + HISTORY_WEB_APPID + '&vversion_platform=2', {
        union_req: HISTORY_UNION_REQ, page_context: context, scene: 2, data_version: 0,
      });
      const msgs = Array.isArray(data.msgs) ? data.msgs : [];
      const hasNext = Boolean(data.has_next);
      if (current === page) {
        const items = [];
        const seen = new Set();
        for (const record of msgs) {
          const mapped = mapHistoryRecord(record);
          if (!mapped || seen.has(mapped.id)) continue;
          seen.add(mapped.id);
          items.push(mapped);
          if (items.length >= 1000) break;
        }
        target = {items, nextPage: hasNext && items.length ? page + 1 : null};
        break;
      }
      if (!hasNext) return {items: [], nextPage: null};
      context = data.page_context;
      if (!context || (typeof context !== 'object' && typeof context !== 'string')) return {items: [], nextPage: null};
    }
    return target || {items: [], nextPage: null};
  }

  async function syncAccountState(input) {
    if (!(await isLoggedIn())) throw host.error('AUTH_REQUIRED', '请先登录腾讯视频账号以同步观看记录');
    const event = typeof input?.event === 'string' ? input.event : '';
    if (event !== 'progress' && event !== 'history') {
      return {ok: true, synced: false, message: '当前连接器只同步观看进度与观看历史'};
    }
    if (input?.active === false) {
      return {ok: false, synced: false, message: '暂不支持从腾讯视频远端删除观看记录'};
    }
    let cid = '';
    let vid = '';
    try {
      const info = splitItemId(input && input.itemId);
      cid = info.cid;
      vid = info.kind === 'video' ? info.vid : '';
      if (input && input.chapterId !== undefined && input.chapterId !== null && input.chapterId !== '') {
        vid = chapterVid(input.chapterId);
      }
    } catch (err) {
      throw err;
    }
    if (!vid) throw host.error('BAD_INPUT', '同步观看记录缺少有效的剧集标识');
    let videoTime = 0;
    const positionMs = Number(input.positionMs);
    const durationMs = Number(input.durationMs);
    const progress = Number(input.progress);
    if (Number.isFinite(positionMs) && positionMs >= 0) {
      videoTime = Math.floor(positionMs / 1000);
    } else if (Number.isFinite(progress) && progress >= 0 && progress <= 1 && Number.isFinite(durationMs) && durationMs > 0) {
      videoTime = Math.floor(durationMs * progress / 1000);
    }
    const body = {
      msgs: [{
        scene: 0, cid, vid, view_date: Math.floor(Date.now() / 1000),
        video_time: Math.max(0, videoTime), play_from: 2,
      }],
    };
    try {
      await historyPost('AddOrUpdate?video_appid=' + HISTORY_APPID + '&vversion_platform=2&vversion_name=' + HISTORY_VERSION, body);
      return {ok: true, synced: true, message: '观看进度已同步到腾讯视频'};
    } catch (err) {
      if (err && err.code === 'AUTH_REQUIRED') throw err;
      return {ok: false, synced: false, message: '观看进度同步失败：' + compactError(err)};
    }
  }

  // ---------- 播放 ----------

  function cookieGuid(cookies) {
    const raw = cookies.video_guid || cookies.qq_domain_video_guid_verify || '';
    return /^[A-Za-z0-9_-]{8,64}$/.test(raw) ? raw : '0000000000000000';
  }

  function pageUrlFor(cid, vid) {
    return cid ? VQQ + '/x/cover/' + cid + '/' + vid + '.html' : VQQ + '/x/page/' + vid + '.html';
  }

  async function makeCkey(vid, cid, guid) {
    const page = pageUrlFor(cid, vid);
    const ts = Math.floor(Date.now() / 1000);
    const payload = vid + '|' + ts + '|mg3c3b04ba|' + APP_VER + '|' + guid + '|' + PLATFORM + '|'
      + page.slice(0, 48) + '|' + UA.toLowerCase().slice(0, 48) + '||Mozilla|Netscape|Windows x86_64|00|';
    let sum = 0;
    for (let i = 0; i < payload.length; i++) sum += payload.charCodeAt(i);
    let data = '|' + sum + '|' + payload;
    const pad = (16 - (data.length % 16)) % 16;
    if (pad) data += ' '.repeat(pad);
    let encrypted;
    try {
      encrypted = await host.crypto.aesEncrypt({
        mode: 'cbc', key: CKEY_KEY_HEX, iv: CKEY_IV_HEX, keyEncoding: 'hex', ivEncoding: 'hex',
        data, dataEncoding: 'utf8', padding: 'none', outputEncoding: 'hex',
      });
    } catch (err) {
      throw host.error('SOURCE_ERROR', '播放签名生成失败：' + compactError(err));
    }
    return String(encrypted).toUpperCase();
  }

  function parseQzJson(text, label) {
    if (typeof text !== 'string' || !text.trim()) throw host.error('PARSE_ERROR', label + '返回为空');
    let payload = text.trim();
    const eq = payload.indexOf('=');
    if (eq >= 0 && !payload.startsWith('{')) payload = payload.slice(eq + 1).trim();
    payload = payload.replace(/;+\s*$/, '');
    try {
      return JSON.parse(payload);
    } catch {
      throw host.error('PARSE_ERROR', label + '返回格式异常');
    }
  }

  async function fetchVinfo(vid, cid, defn, hevc, cookies, hls = false) {
    const guid = cookieGuid(cookies || {});
    const page = pageUrlFor(cid, vid);
    const ckey = await makeCkey(vid, cid, guid);
    const query = [
      ['vid', vid], ['cid', cid || ''], ['cKey', ckey], ['encryptVer', '8.1'],
      ['spcaptiontype', '1'], ['sphls', hls ? '2' : '0'], ['dtype', hls ? '3' : '1'],
      ['defn', defn], ['spsrt', '2'],
      ['sphttps', '1'], ['otype', 'json'], ['spwm', '1'], ['hevclv', hevc ? '28' : '0'],
      ['drm', '40'], ['spvideo', '4'], ['spsfrhdr', '100'], ['host', 'v.qq.com'],
      ['referer', 'v.qq.com'], ['ehost', page], ['appVer', APP_VER], ['platform', PLATFORM],
      ['guid', guid], ['flowid', randomFlowId()],
    ].map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v))).join('&');
    const response = await host.request({
      url: H5VV + '/getvinfo?' + query, method: 'GET',
      headers: {
        'User-Agent': UA, 'Referer': page, 'Origin': VQQ, 'Accept': '*/*',
      },
    });
    assertHttp(response, '腾讯视频播放接口');
    const root = parseQzJson(response.body, '腾讯视频播放接口');
    const em = Number(root.em);
    if (Number.isFinite(em) && em !== 0) {
      if (em === 94) throw host.error('RATE_LIMITED', '腾讯视频提示同时播放设备已超限，请稍后重试或管理登录设备');
      if (em === 93) throw host.error('RATE_LIMITED', '腾讯视频账号触发播放限制，请稍后再试');
      throw host.error('ACCESS_DENIED', '腾讯视频播放接口拒绝请求（em=' + em + '）');
    }
    return root;
  }

  function randomFlowId() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    const bytes = new Uint8Array(host.random(32));
    for (let i = 0; i < 32; i++) out += chars[bytes[i] % chars.length];
    return out;
  }

  function qualityList(probe) {
    const list = [];
    const seen = new Set();
    const raw = probe && probe.fl && Array.isArray(probe.fl.fi) ? probe.fl.fi : [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const name = typeof entry.name === 'string' ? entry.name.trim() : '';
      if (!/^[a-z0-9]{1,12}$/.test(name) || seen.has(name)) continue;
      const width = positiveInt(entry.width);
      const height = positiveInt(entry.height);
      if (!width || !height) continue;
      seen.add(name);
      list.push(entry);
    }
    list.sort((a, b) => (Number(b.height) - Number(a.height)) || (Number(b.bandwidth || 0) - Number(a.bandwidth || 0)));
    if (!list.length) {
      for (const name of ['shd', 'hd', 'sd']) {
        list.push({name, width: name === 'shd' ? 1280 : name === 'hd' ? 854 : 480, height: name === 'shd' ? 720 : name === 'hd' ? 480 : 270});
      }
    }
    return list.slice(0, 8);
  }

  function matchesQuality(vi, entry) {
    if (!vi || typeof vi !== 'object') return false;
    const fsV = Number(vi.fs);
    const fsE = Number(entry.fs);
    if (Number.isFinite(fsE) && fsE > 0) {
      if (!Number.isFinite(fsV) || fsV <= 0) return false;
      const tolerance = Math.max(4096, fsE * 0.002);
      return Math.abs(fsV - fsE) <= tolerance;
    }
    const hV = Number(vi.vh);
    const hE = Number(entry.height);
    return Number.isFinite(hV) && Number.isFinite(hE) && Math.abs(hV - hE) <= 8;
  }

  function hlsQualityMatches(vi, entry) {
    if (!vi || typeof vi !== 'object' || !entry) return false;
    const hV = Number(vi.vh);
    const hE = Number(entry.height);
    if (Number.isFinite(hV) && hV > 0 && Number.isFinite(hE) && hE > 0 && Math.abs(hV - hE) <= 8) return true;
    const wV = Number(vi.vw);
    const wE = Number(entry.width);
    return Number.isFinite(wV) && wV > 0 && Number.isFinite(wE) && wE > 0 && Math.abs(wV - wE) <= 8;
  }

  function pickStreamBase(vi) {
    const ui = vi && vi.ul && Array.isArray(vi.ul.ui) ? vi.ul.ui : [];
    for (const entry of ui) {
      if (!entry || typeof entry.url !== 'string') continue;
      const url = entry.url.trim();
      if (!/^https:\/\//i.test(url)) continue;
      if (!allowedHost(hostOf(url))) continue;
      if (/[\x00-\x20\x7f\\]/.test(url)) continue;
      return url;
    }
    return '';
  }

  function validFilename(name) {
    return typeof name === 'string' && /^[A-Za-z0-9._-]{1,200}$/.test(name) && !name.includes('..');
  }

  function validVkey(key) {
    return typeof key === 'string' && key.length >= 8 && key.length <= 2048 && /^[A-Za-z0-9+/=_-]+$/.test(key);
  }

  function makeSource(vid, defn, entry, d, hevc) {
    if (!d || !d.vl || !Array.isArray(d.vl.vi) || !d.vl.vi[0]) return null;
    const vi = d.vl.vi[0];
    if (!matchesQuality(vi, entry)) return null;
    if (!validFilename(vi.fn) || !validVkey(vi.fvkey)) return null;
    const base = pickStreamBase(vi);
    if (!base) return null;
    const url = base + vi.fn + '?vkey=' + vi.fvkey;
    if (!allowedHost(hostOf(url))) return null;
    const preview = Number(d.preview);
    const td = Number(vi.td);
    const trial = Number.isFinite(preview) && preview > 0 && Number.isFinite(td) && td > 0 && preview < td * 0.85;
    const height = positiveInt(entry.height) || positiveInt(vi.vh);
    const audioBw = Number(entry.audiobandwidth);
    const name = oneLine(entry.sname || QUALITY_LABELS[defn] || defn, 30);
    const resolution = oneLine(entry.resolution || (height ? height + 'P' : ''), 16);
    const parts = [];
    if (resolution) parts.push(resolution);
    parts.push(name);
    if (Number.isFinite(audioBw) && audioBw > 0) parts.push('音频 ' + Math.round(audioBw / 1000) + 'kbps');
    if (trial) parts.push('试看 ' + Math.round(preview) + ' 秒');
    let label = parts.join(' · ');
    if (label.length > 100) label = label.slice(0, 100);
    const source = {
      id: defn + (hevc ? '-hevc' : '-avc'),
      label, url, mimeType: 'video/mp4',
      quality: defn.slice(0, 40),
      expiresAt: Number.isFinite(Number(vi.ct)) && Number(vi.ct) > 0 ? Math.floor(Date.now() + Number(vi.ct) * 1000) : null,
      headers: {Referer: VQQ + '/'},
    };
    if (height) source.height = height;
    const bandwidth = Number(entry.bandwidth);
    if (Number.isFinite(bandwidth) && bandwidth > 0) source.bandwidth = bandwidth;
    if (trial) source.trial = true;
    return source;
  }

  function makeHlsSource(vid, defn, entry, d, hevc) {
    if (!d || !d.vl || !Array.isArray(d.vl.vi) || !d.vl.vi[0]) return null;
    const vi = d.vl.vi[0];
    if (!hlsQualityMatches(vi, entry)) return null;
    const playlist = vi.ul && typeof vi.ul.m3u8 === 'string' ? vi.ul.m3u8 : '';
    if (Number(vi.drm) > 0 || /#EXT-X-(?:SESSION-)?KEY/i.test(playlist)) return null; // 不把 DRM/加密 HLS 当普通线路返回
    const ui = vi.ul && Array.isArray(vi.ul.ui) ? vi.ul.ui : [];
    let url = '';
    for (const entryUi of ui) {
      if (!entryUi || typeof entryUi.url !== 'string') continue;
      const raw = entryUi.url.trim();
      if (!/^https:\/\//i.test(raw)) continue;
      if (!/\.m3u8(?:\?|$)/i.test(raw)) continue;
      if (!allowedHost(hostOf(raw))) continue;
      if (/[\x00-\x20\x7f\\]/.test(raw)) continue;
      url = raw;
      break;
    }
    if (!url) return null;
    const preview = Number(d.preview);
    const td = Number(vi.td);
    const trial = Number.isFinite(preview) && preview > 0 && Number.isFinite(td) && td > 0 && preview < td * 0.85;
    const height = positiveInt(entry.height) || positiveInt(vi.vh);
    const audioBw = Number(entry.audiobandwidth);
    const name = oneLine(entry.sname || QUALITY_LABELS[defn] || defn, 30);
    const resolution = oneLine(entry.resolution || (height ? height + 'P' : ''), 16);
    const parts = [];
    if (resolution) parts.push(resolution);
    parts.push(name);
    if (Number.isFinite(audioBw) && audioBw > 0) parts.push('音频 ' + Math.round(audioBw / 1000) + 'kbps');
    if (trial) parts.push('试看 ' + Math.round(preview) + ' 秒');
    let label = parts.join(' · ') + ' · HLS';
    if (label.length > 100) label = label.slice(0, 100);
    const source = {
      id: defn + (hevc ? '-hevc' : '-avc') + '-hls',
      label, url, mimeType: 'application/vnd.apple.mpegurl',
      quality: defn.slice(0, 40),
      expiresAt: Number.isFinite(Number(vi.ct)) && Number(vi.ct) > 0 ? Math.floor(Date.now() + Number(vi.ct) * 1000) : null,
      headers: {Referer: VQQ + '/'},
    };
    if (height) source.height = height;
    const bandwidth = Number(entry.bandwidth);
    if (Number.isFinite(bandwidth) && bandwidth > 0) source.bandwidth = bandwidth;
    if (trial) source.trial = true;
    return source;
  }

  function subtitlesFrom(probe) {
    const out = [];
    const fi = probe && probe.sfl && Array.isArray(probe.sfl.fi) ? probe.sfl.fi : [];
    const seen = new Set();
    for (const item of fi) {
      if (!item || typeof item !== 'object') continue;
      const url = httpsUrl(item.url || item.src);
      if (!url || seen.has(url)) continue;
      const lang = oneLine(String(item.lang || item.language || 'und'), 32).slice(0, 32) || 'und';
      const label = LANGUAGE_LABELS[lang.toLowerCase()] || oneLine(lang, 60);
      const captionType = Number(item.captionType);
      let mimeType = 'text/vtt';
      const lower = url.toLowerCase();
      if (lower.includes('.srt') || captionType === 1) mimeType = 'application/x-subrip';
      else if (lower.includes('.ass')) mimeType = 'text/x-ssa';
      else if (lower.includes('.xml') || captionType === 3) mimeType = 'application/xml';
      seen.add(url);
      out.push({url, label, language: lang, mimeType});
      if (out.length >= 30) break;
    }
    return out;
  }

  function normalizePreference(raw) {
    const value = String(raw == null ? '' : raw).trim().toLowerCase();
    if (!value || value === 'auto') return '';
    if (['suhd', 'uhd', 'hdr10', 'fhd', 'shd', 'hd', 'sd'].includes(value)) return value;
    if (value === '4k' || value === '2160p' || value === '2160') return 'uhd';
    if (value === '1080p' || value === '1080' || value === '蓝光') return 'fhd';
    if (value === '720p' || value === '720' || value === '高清') return 'shd';
    if (value === '480p' || value === '480' || value === '标清') return 'hd';
    if (value === '270p' || value === '360p' || value === '流畅') return 'sd';
    return '';
  }

  function prefRank(defn, entry, pref) {
    if (!pref) return 0;
    if (defn === pref) return 2;
    const height = Number(entry.height);
    const wanted = pref === 'suhd' || pref === 'uhd' || pref === 'hdr10' ? 2160
      : pref === 'fhd' ? 1080 : pref === 'shd' ? 720 : pref === 'hd' ? 480 : 270;
    return height >= wanted ? 1 : 0;
  }

  async function resolveVideo(input) {
    const info = splitItemId(input && input.itemId);
    let vid = info.vid;
    let rawChapterId = input && input.chapterId !== undefined && input.chapterId !== null && input.chapterId !== ''
      ? String(input.chapterId) : '';
    // 部分宿主在合集尚未选集时会把合集 ID 直接当作 chapterId 传入；按首集处理。
    if (info.kind === 'cover' && (rawChapterId === info.cid || rawChapterId === 'cid:' + info.cid)) rawChapterId = '';
    if (rawChapterId && !(info.kind === 'video' && rawChapterId === info.vid)) {
      vid = chapterVid(rawChapterId);
    }
    if (!vid && info.kind === 'cover') {
      const firstPage = await fetchEpisodePage(info.cid, 1);
      const first = firstPage.chapters.find((chapter) => chapter && chapter.id);
      if (!first) throw host.error('NOT_FOUND', '这个腾讯视频作品暂无可播放剧集');
      vid = first.id;
    }
    const cid = info.cid;
    const cookies = await readCookies();
    const settings = input && input.settings && typeof input.settings === 'object' ? input.settings : {};
    const hevc = String(settings.codecPref || '') === 'hevc';
    const pref = normalizePreference(input && input.preferredLevel) || normalizePreference(settings.preferredQuality);
    const probeDefn = pref || 'shd';
    const probe = await fetchVinfo(vid, cid, probeDefn, hevc, cookies);
    if (!probe.vl || !Array.isArray(probe.vl.vi) || !probe.vl.vi[0]) {
      throw host.error('NOT_FOUND', '没有取到这个视频的播放信息');
    }
    const ladder = qualityList(probe);
    const requests = ladder.map(async (entry) => {
      try {
        let data = probe;
        if (!(entry.name === probeDefn && makeSource(vid, entry.name, entry, probe, hevc))) {
          data = await fetchVinfo(vid, cid, entry.name, hevc, cookies);
        }
        const source = makeSource(vid, entry.name, entry, data, hevc);
        if (!source) return null;
        return {source, entry};
      } catch (err) {
        if (err && (err.code === 'AUTH_REQUIRED' || err.code === 'RATE_LIMITED')) throw err;
        return null;
      }
    });
    const hlsRequests = ladder.map(async (entry) => {
      try {
        const data = await fetchVinfo(vid, cid, entry.name, hevc, cookies, true);
        const source = makeHlsSource(vid, entry.name, entry, data, hevc);
        if (!source) return null;
        return {source, entry};
      } catch {
        return null;
      }
    });
    const [settled, hlsSettled] = await Promise.all([Promise.all(requests), Promise.all(hlsRequests)]);
    const found = [...settled.filter(Boolean), ...hlsSettled.filter(Boolean)];
    if (!found.length) {
      if (!isLoggedInCookies(cookies)) {
        throw host.error('AUTH_REQUIRED', '该内容需要登录腾讯视频账号后播放；若为会员内容还需腾讯视频 VIP 会员');
      }
      throw host.error('VIP_REQUIRED', '当前账号没有可播放的清晰度，可能需要腾讯视频 VIP 会员');
    }
    found.sort((a, b) => (prefRank(b.entry.name, b.entry, pref) - prefRank(a.entry.name, a.entry, pref))
      || (Number(b.source.height || 0) - Number(a.source.height || 0))
      || (Number(b.source.bandwidth || 0) - Number(a.source.bandwidth || 0))
      || (Number(b.source.mimeType === 'application/vnd.apple.mpegurl') - Number(a.source.mimeType === 'application/vnd.apple.mpegurl')));
    const sources = found.slice(0, 30).map((row) => row.source);
    return {
      kind: 'video',
      sources,
      subtitles: subtitlesFrom(probe),
    };
  }

  async function resolve(input) {
    return resolveVideo(input || {});
  }

  async function resolveShareUrl(input) {
    const raw = typeof input?.url === 'string' ? input.url : (typeof input?.shareUrl === 'string' ? input.shareUrl : '');
    if (!raw.trim() || raw.length > 4096) throw host.error('BAD_INPUT', '缺少腾讯视频分享链接');
    let cid = '';
    let vid = '';
    const coverMatch = /\/x\/cover\/([A-Za-z0-9_-]{6,40})(?:\/([A-Za-z0-9_-]{6,40}))?(?:\.html)?/.exec(raw);
    if (coverMatch) {
      cid = coverMatch[1];
      if (coverMatch[2]) vid = coverMatch[2];
    }
    if (!cid && !vid) {
      const detailMatch = /\/detail\/[A-Za-z0-9]\/([A-Za-z0-9_-]{6,40})/.exec(raw);
      if (detailMatch) cid = detailMatch[1];
    }
    if (!cid && !vid) {
      const mobileCover = /\/cover\/[A-Za-z0-9]\/([A-Za-z0-9_-]{6,40})(?:\/([A-Za-z0-9_-]{6,40}))?(?:\.html)?/.exec(raw);
      if (mobileCover) {
        cid = mobileCover[1];
        if (mobileCover[2]) vid = mobileCover[2];
      }
    }
    if (!vid) {
      const pageMatch = /\/x\/page\/([A-Za-z0-9_-]{6,40})(?:\.html)?/.exec(raw);
      if (pageMatch) vid = pageMatch[1];
    }
    if (!cid) {
      const qcid = /[?&]cid=([A-Za-z0-9_-]{6,40})/.exec(raw);
      if (qcid) cid = qcid[1];
    }
    if (!vid) {
      const qvid = /[?&]vid=([A-Za-z0-9_-]{6,40})/.exec(raw);
      if (qvid) vid = qvid[1];
    }
    if (!cid && !vid) throw host.error('BAD_INPUT', '无法从链接中识别腾讯视频作品标识');
    let itemId;
    if (cid) {
      safeToken(cid, '作品标识');
      itemId = cid;
      if (!vid) {
        const firstPage = await fetchEpisodePage(cid, 1);
        const first = firstPage.chapters.find((chapter) => chapter && chapter.id);
        if (!first) throw host.error('NOT_FOUND', '这个腾讯视频作品暂无可播放剧集');
        vid = first.id;
      }
    } else {
      safeToken(vid, '视频标识');
      itemId = 'vid:' + vid;
    }
    return resolveVideo({
      itemId, chapterId: vid, title: input?.title, preferredLevel: input?.preferredLevel, settings: input?.settings,
    });
  }

  // ---------- 弹幕 ----------

  async function fetchDanmakuSegment(vid, segmentName) {
    let url;
    const m = /^t\/v1\/(\d+)\/(\d+)$/.exec(segmentName);
    if (m) url = DM + '/barrage/segment/' + vid + '/t/v1/' + m[1] + '/' + m[2];
    else url = DM + '/barrage/segment/' + vid + '/t/v1/' + segmentName;
    let response;
    try {
      response = await host.request({
        url, method: 'GET',
        headers: {'User-Agent': UA, 'Referer': VQQ + '/', 'Accept': 'application/json'},
      });
    } catch (err) {
      if (err && err.code) throw err;
      throw host.error('NETWORK_ERROR', '弹幕分段请求失败');
    }
    if (response.status < 200 || response.status >= 300) {
      throw host.error('HTTP_ERROR', '弹幕分段暂时不可用（HTTP ' + response.status + '）');
    }
    let data;
    try { data = JSON.parse(response.body); } catch {
      throw host.error('PARSE_ERROR', '弹幕分段返回格式异常');
    }
    return Array.isArray(data.barrage_list) ? data.barrage_list : [];
  }

  function danmakuText(raw) {
    if (typeof raw !== 'string') return '';
    const text = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ').trim();
    return text.length > 200 ? text.slice(0, 200) : text;
  }

  function danmakuFromRaw(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const text = danmakuText(raw.content);
    if (!text) return null;
    const timeMs = Math.floor(Number(raw.time_offset));
    if (!Number.isFinite(timeMs) || timeMs < 0) return null;
    const comment = {timeMs, text};
    const styleRaw = raw.content_style;
    if (typeof styleRaw === 'string' && styleRaw.length && styleRaw.length <= 2000) {
      try {
        const style = JSON.parse(styleRaw);
        if (style && typeof style === 'object') {
          if (typeof style.color === 'string' && /^[0-9a-fA-F]{6}$/.test(style.color)) {
            comment.color = parseInt(style.color, 16);
          }
          if (Number.isFinite(Number(style.position)) && Number(style.position) > 0) {
            comment.mode = Number(style.position);
          }
        }
      } catch {
        // content_style 只是可选样式。
      }
    }
    const nick = oneLine(raw.nick || raw.name, 100);
    if (nick) comment.sender = nick;
    return comment;
  }

  async function searchDanmaku(input) {
    const query = oneLine(input && input.query, 100);
    if (!query) return {animes: []};
    const episodeFilter = input && input.episode !== undefined && input.episode !== null && input.episode !== ''
      ? positiveInt(input.episode) : null;
    const rawList = await searchRaw(query, 1);
    const seenAnime = new Set();
    const animes = [];
    for (const raw of rawList) {
      const mapped = mapSearchItem(raw);
      if (!mapped) continue;
      if (seenAnime.has(mapped.item.id)) continue;
      seenAnime.add(mapped.item.id);
      if (mapped.externalOnly) continue;
      if (mapped.kind === 'cover') {
        let chapters = [];
        try {
          const seenChapter = new Set();
          let nextPage = 1;
          let pages = 0;
          while (nextPage && pages < 2) {
            const result = await fetchEpisodePage(mapped.rawId, nextPage);
            pages += 1;
            for (const chapter of (result.chapters || [])) {
              if (!chapter || !chapter.id || seenChapter.has(chapter.id)) continue;
              seenChapter.add(chapter.id);
              chapters.push(chapter);
            }
            nextPage = result.nextPage;
          }
        } catch {
          chapters = [];
        }
        if (!chapters.length) {
          chapters = embeddedEpisodes(mapped).map((ep) => ({id: ep.episodeId, title: ep.episodeTitle, episodeNumber: ep.episodeNumber}));
        }
        const episodes = chapters.map((ch) => ({
          episodeId: ch.id,
          episodeTitle: oneLine(ch.title, 200) || '正片',
          ...(Number.isFinite(ch.episodeNumber) ? {episodeNumber: ch.episodeNumber} : {}),
        })).filter((ep) => Boolean(ep.episodeId));
        animes.push({
          animeId: mapped.rawId, animeTitle: mapped.title,
          episodes: filterDanmakuEpisodes(episodes, episodeFilter),
        });
      } else {
        const episodes = [{
          episodeId: mapped.rawId,
          episodeTitle: mapped.title,
          episodeNumber: 1,
        }];
        animes.push({
          animeId: mapped.item.id, animeTitle: mapped.title,
          episodes: filterDanmakuEpisodes(episodes, episodeFilter),
        });
      }
      if (animes.length >= 5) break;
    }
    return {animes: animes.filter((anime) => anime.episodes.length > 0)};
  }

  function embeddedEpisodes(mapped) {
    const site = mapped.episodeSites && mapped.episodeSites[0];
    const list = site && Array.isArray(site.episodeInfoList) ? site.episodeInfoList : [];
    const out = [];
    const seen = new Set();
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const vid = typeof item.id === 'string' ? item.id.trim() : '';
      if (!/^[A-Za-z0-9_-]{6,40}$/.test(vid) || seen.has(vid)) continue;
      seen.add(vid);
      const title = oneLine(item.title || item.play_title || '', 200) || '正片';
      const num = /^\d{1,5}$/.test(String(item.title || '').trim()) ? Number(item.title) : null;
      out.push({
        episodeId: vid, episodeTitle: title, ...(num !== null ? {episodeNumber: num} : {}),
      });
      if (out.length >= 100) break;
    }
    return out;
  }

  function filterDanmakuEpisodes(episodes, episodeFilter) {
    if (!episodeFilter) return episodes;
    return episodes.filter((ep) => ep.episodeNumber === episodeFilter);
  }

  async function getDanmaku(input) {
    let rawId = typeof input?.episodeId === 'string' ? input.episodeId.trim() : '';
    if (rawId.startsWith('vid:')) rawId = rawId.slice(4);
    if (rawId && !/^[A-Za-z0-9_-]{6,40}$/.test(rawId)) {
      const tail = rawId.split(/[\/|:]/).filter(Boolean).pop();
      if (tail && /^[A-Za-z0-9_-]{6,40}$/.test(tail)) rawId = tail;
    }
    const vid = safeToken(rawId, '弹幕视频标识');
    const baseResponse = await requestText(
      DM + '/barrage/base/' + encodeURIComponent(vid),
      {headers: {'User-Agent': UA, 'Referer': VQQ + '/', 'Accept': 'application/json'}},
      '腾讯视频弹幕索引'
    );
    let base;
    try { base = JSON.parse(baseResponse.body); } catch {
      throw host.error('PARSE_ERROR', '腾讯视频弹幕索引格式异常');
    }
    const rawSegments = base && base.segment_index && typeof base.segment_index === 'object'
      ? Object.values(base.segment_index) : [];
    const segments = [];
    for (const seg of rawSegments) {
      if (!seg || typeof seg !== 'object') continue;
      const start = Number(seg.segment_start);
      const name = typeof seg.segment_name === 'string' ? seg.segment_name.trim() : '';
      if (!Number.isFinite(start) || start < 0 || !/^t\/v1\/\d+\/\d+$/.test(name)) continue;
      segments.push({start, name});
    }
    segments.sort((a, b) => a.start - b.start);
    const uniqueSegments = [];
    const seenSeg = new Set();
    for (const segment of segments) {
      if (seenSeg.has(segment.start)) continue;
      seenSeg.add(segment.start);
      uniqueSegments.push(segment);
    }
    if (!uniqueSegments.length) return {comments: []};
    let selected = uniqueSegments;
    const MAX_SEGMENTS = 300;
    if (selected.length > MAX_SEGMENTS) {
      const step = selected.length / MAX_SEGMENTS;
      const sampled = [];
      for (let i = 0; i < MAX_SEGMENTS; i++) sampled.push(selected[Math.floor(i * step)]);
      selected = sampled;
    }
    const settings = input && input.settings && typeof input.settings === 'object' ? input.settings : {};
    let limit = Number(settings.danmakuLimit);
    if (!Number.isFinite(limit) || limit <= 0) limit = 10000;
    limit = Math.floor(limit);
    if (limit > 60000) limit = 60000;
    const perSegment = Math.max(1, Math.floor(limit / selected.length));
    const batches = new Array(selected.length);
    let cursor = 0;
    let failures = 0;
    async function worker() {
      while (true) {
        const index = cursor++;
        if (index >= selected.length) return;
        try {
          batches[index] = await fetchDanmakuSegment(vid, selected[index].name);
        } catch (err) {
          if (err && (err.code === 'AUTH_REQUIRED' || err.code === 'RATE_LIMITED')) throw err;
          failures += 1;
          batches[index] = [];
        }
      }
    }
    const workers = [];
    for (let i = 0; i < Math.min(4, selected.length); i++) workers.push(worker());
    await Promise.all(workers);
    if (failures >= selected.length) throw host.error('NETWORK_ERROR', '弹幕加载失败，请检查网络后重试');
    const comments = [];
    const seenComments = new Map();
    for (let s = 0; s < batches.length; s++) {
      let list = Array.isArray(batches[s]) ? batches[s] : [];
      if (perSegment > 0 && list.length > perSegment) {
        const step = Math.ceil(list.length / perSegment);
        const sampled = [];
        for (let i = 0; i < list.length; i += step) sampled.push(list[i]);
        list = sampled;
      }
      for (const raw of list) {
        const comment = danmakuFromRaw(raw);
        if (!comment) continue;
        const dedupeKey = raw && raw.id ? 'id:' + raw.id : ('t:' + comment.timeMs + '|' + comment.text);
        if (seenComments.has(dedupeKey)) continue;
        seenComments.set(dedupeKey, true);
        comments.push(comment);
        if (comments.length >= Math.min(60000, limit + selected.length)) break;
      }
      if (comments.length >= Math.min(60000, limit + selected.length)) break;
    }
    comments.sort((a, b) => (a.timeMs || 0) - (b.timeMs || 0));
    return {comments};
  }

  // ---------- 设置 ----------

  async function settings() {
    return {
      items: [
        {
          key: 'preferredQuality',
          title: '首选画质（含音质）',
          description: '清晰度越高，随视频流提供的音频码率通常也越高；播放列表会标注实际音频码率和试看时长。',
          type: 'radio',
          defaultValue: 'auto',
          options: {
            auto: '自动（最高可用）',
            suhd: '臻彩MAX 4K',
            uhd: '4K 超高清',
            fhd: '1080P 蓝光（高音质）',
            shd: '720P 高清',
            hd: '480P 标清',
            sd: '270P 流畅（省流）',
          },
        },
        {
          key: 'codecPref',
          title: '编码偏好',
          description: '默认 H.264 / AVC 兼容性最好；设备支持时可尝试 H.265 / HEVC 以减小体积。',
          type: 'radio',
          defaultValue: 'h264',
          options: {h264: 'H.264 / AVC（推荐）', hevc: 'H.265 / HEVC（设备支持时）'},
        },
        {
          key: 'danmakuLimit',
          title: '弹幕条数上限',
          description: '超过上限时按时间均匀抽样以覆盖全片；上限越高加载越慢。',
          type: 'radio',
          defaultValue: '10000',
          options: {'4000': '4000 条（省流）', '10000': '10000 条（均衡）', '20000': '20000 条（丰富）'},
        },
        {
          key: 'homeChannel',
          title: '发现页频道',
          description: '发现页默认浏览的腾讯视频频道；切换后会重新加载该频道的推荐内容。',
          type: 'radio',
          defaultValue: '100101',
          options: {
            '100101': '首页推荐', '100113': '电视剧', '100173': '电影', '100109': '综艺',
            '100119': '动漫', '100105': '纪录片', '100150': '少儿', '120188': '免费短剧',
          },
        },
      ],
    };
  }

  return {
    latest,
    search: async (input) => {
      const page = pageNumber(input && input.page);
      const query = oneLine(input && input.query, 100);
      if (!query) return {items: [], nextPage: null};
      const rawList = await searchRaw(query, page);
      const mappedList = [];
      const seen = new Set();
      for (const raw of rawList) {
        const mapped = mapSearchItem(raw);
        if (!mapped || seen.has(mapped.item.id)) continue;
        seen.add(mapped.item.id);
        mappedList.push(mapped);
      }
      // 腾讯视频综合搜索会把单视频解说/片段排在合集前面，正片合集多在 areaBoxList 中。
      // 有正片合集时只返回合集；没有合集时才回退到单视频，并过滤明显的解说/片段标题。
      const wantsClip = /解说|解读|盘点|混剪|速看|一口气|影评|吐槽|拆解|解析|预告|花絮|片段|彩蛋|名场面|纯享/i.test(query);
      const allCovers = mappedList.filter((mapped) => mapped.kind === 'cover');
      const playableCovers = allCovers.filter((mapped) => !mapped.externalOnly);
      const covers = wantsClip ? playableCovers : playableCovers.filter((mapped) => !isClipTitle(mapped.title));
      const matchingAllCovers = allCovers.filter((mapped) => matchesQuery(mapped.title, query));
      const matchingCovers = covers.filter((mapped) => matchesQuery(mapped.title, query));
      let chosen = matchingCovers;
      if (!chosen.length) {
        if (matchingAllCovers.length) {
          // 查询命中了合集，但它们在爱奇艺/优酷等外部平台或只是解说合集；宁可不显示无关条目。
          chosen = [];
        } else {
          // 查询可能是演员或题材；没有标题命中时保留腾讯搜索给出的相关正片。
          chosen = covers;
        }
      }
      if (!chosen.length && !matchingAllCovers.length && !playableCovers.length) {
        const singles = mappedList.filter((mapped) => mapped.kind === 'video');
        const clean = singles.filter((mapped) => !isClipTitle(mapped.title));
        chosen = clean.length ? clean : (wantsClip ? singles : []);
      }
      const items = [];
      for (const mapped of chosen) {
        items.push(mapped.item);
        await cacheItem(mapped.item.id, cachePayload(mapped));
        if (items.length >= 1000) break;
      }
      const nextPage = items.length > 0 && rawList.length >= SEARCH_PAGE_SIZE ? page + 1 : null;
      return {items, nextPage};
    },
    detail,
    chapters,
    resolve,
    resolveShareUrl,
    loginUi,
    logout,
    profile,
    accountProfile,
    library,
    syncAccountState,
    searchDanmaku,
    getDanmaku,
    settings,
  };
}
