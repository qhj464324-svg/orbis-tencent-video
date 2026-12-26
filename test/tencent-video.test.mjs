import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import createPlugin from '../plugins/tencent-video/index.js';
import {createTestHost} from '../sdk/host-helpers.mjs';
import {validateManifest, validateMethods, validateResult} from '../sdk/validate.mjs';

const manifest = validateManifest(JSON.parse(await readFile(new URL('../plugins/tencent-video/manifest.json', import.meta.url), 'utf8')));

const COVER = 'rjae621myqca41h';
const VID = 'j0032ubhl9s';
const SINGLE = 'w00400y30sh';
const IMAGE = 'http://puui.qpic.cn/vcover_vt_pic/0/rjae621myqca41h/0';
const PLAY_BASE = 'https://vlive.qqvideo.tc.qq.com/Z_test/svp_50112/';

const LADDER = [
  {name: 'sd', width: 480, height: 270, fs: 1000, resolution: '270P', sname: '流畅', audiobandwidth: 31000, bandwidth: 200000},
  {name: 'hd', width: 864, height: 486, fs: 2000, resolution: '480P', sname: '标清', audiobandwidth: 48000, bandwidth: 300000},
  {name: 'shd', width: 1280, height: 720, fs: 3000, resolution: '720P', sname: '准高清', audiobandwidth: 63000, bandwidth: 500000},
];

function plain(data, status = 200) {
  return {status, body: JSON.stringify(data)};
}
function headerValue(input, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(input.headers ?? {})) {
    if (key.toLowerCase() === wanted) return value;
  }
  return '';
}
function jsonp(data) {
  return {status: 200, body: 'QZOutputJson=' + JSON.stringify(data) + ';'};
}

function searchPayloadData(pagenum) {
  const cover = {
    doc: {id: 'mzc002001wf6pjn', dataType: 2},
    videoInfo: {
      title: '庆余年<em>第三季</em>', year: 2026, typeName: '电视剧', area: '内地',
      directors: ['测试导演'], actors: ['测试演员甲', '测试演员乙'], imgUrl: IMAGE, descrip: '测试简介',
      episodeSites: [{enName: 'qq', showName: '腾讯视频', totalEpisode: 46,
        episodeInfoList: [{id: 'i0032qxbi2v', title: '1', play_title: '庆余年 第01集'}]}],
    },
  };
  const single = {
    doc: {id: SINGLE, dataType: 1},
    videoInfo: {
      title: '单视频片段：庆余年名场面', year: 0, typeName: '综艺', area: '内地',
      directors: [], actors: ['测试演员丙'], imgUrl: '//puui.qpic.cn/single.jpg', descrip: '单视频简介',
    },
  };
  if (pagenum === 0) {
    // 综合搜索把单视频片段放在 normalList，真正的合集可能在 areaBoxList。
    const normal = [single];
    for (let i = 1; i < 30; i += 1) {
      normal.push({doc: {id: 'rec_query_' + i, dataType: 0}, videoInfo: {title: '推荐词'}});
    }
    return {
      errcode: 0,
      normalList: {totalNum: 400, itemList: normal},
      areaBoxList: [{itemList: [cover]}],
    };
  }
  if (pagenum === 1) {
    return {
      errcode: 0,
      normalList: {totalNum: 400, itemList: [{
        doc: {id: 'mzc002002kqssyu', dataType: 2},
        videoInfo: {title: '庆余年第二季', year: 2024, typeName: '电视剧', area: '内地', imgUrl: IMAGE, descrip: '第二季简介',
          episodeSites: [{enName: 'qq', showName: '腾讯视频', episodeInfoList: []}]},
      }]},
      areaBoxList: [],
    };
  }
  return {errcode: 0, normalList: {totalNum: 0, itemList: []}, areaBoxList: []};
}

function searchRawItems(pagenum) {
  const data = searchPayloadData(pagenum);
  const out = [...data.normalList.itemList];
  for (const box of data.areaBoxList) out.push(...(box.itemList || []));
  return out;
}

function introPayload() {
  return {
    ret: 0, msg: '',
    data: {module_list_datas: [{module_datas: [{
      module_params: {mod_title: '庆余年', page_id: 'detail_introduction'},
      item_data_lists: {item_datas: [{
        item_params: {
          title: '庆余年', cover_description: '某大学生范闲的成长故事。', episode_all: '46', year: '2019',
          type: '2', tag_text: 'VIP', main_genres: '古装', sub_genre: '剧情', area_name: '内地',
          new_pic_hz: IMAGE, new_pic_vt: IMAGE, hot_num: '11848',
        },
        sub_items: {star_list: {item_datas: [
          {item_params: {name: '张若昀'}}, {item_params: {name: '李沁'}},
        ]}},
      }]},
    }]}]},
  };
}

function singleIntroPayload() {
  return {
    ret: 0, msg: '',
    data: {module_list_datas: [{module_datas: [{
      module_params: {mod_title: '脱口秀示例', page_id: 'detail_introduction'},
      item_data_lists: {item_datas: [{
        item_params: {
          title: '单视频片段', short_description: '单视频的简短简介', year: '2024',
          type: '10', tag_text: 'VIP', main_genres: '脱口秀', area_name: '内地',
          new_pic_hz: IMAGE, new_pic_vt: IMAGE,
        },
        sub_items: {star_list: {item_datas: [{item_params: {name: '测试主持'}}]}},
      }]},
    }]}]},
  };
}

function episodeRows(pageContext) {
  if (pageContext === '') {
    return [
      {vid: 'i0032qxbi2v', title: '1', play_title: '庆余年 第01集', duration: '2687', is_trailer: '0', image_url: 'http://puui.qpic.cn/ep1.jpg', seo_desc: '第一集简介'},
      {vid: 'j0032ubhl9s', title: '2', play_title: '庆余年 第02集', duration: '2751', is_trailer: '0', image_url: 'https://puui.qpic.cn/ep2.jpg'},
      {vid: 'x0032o977cc', title: '3', play_title: '庆余年 第03集', duration: '2712', is_trailer: '0'},
      {vid: 'trailer00001', title: '预告', play_title: '终极预告', duration: '90', is_trailer: '1'},
    ];
  }
  if (pageContext === 'TAB_PAGE_2') {
    return [
      {vid: 'k00334tnhys', title: '31', play_title: '庆余年 第31集', duration: '2700', is_trailer: '0'},
    ];
  }
  return [];
}

function episodePayload(pageContext, nonce = '0') {
  const tabs = [
    {page_context: 'TAB_PAGE_1', begin: 1, end: 30, selected: true},
    {page_context: 'TAB_PAGE_2', begin: 31, end: 46, selected: false},
  ];
  return {
    ret: 0, msg: '',
    data: {module_list_datas: [{module_datas: [{
      module_params: {
        mod_title: '剧集与更新', page_id: 'vsite_episode_list', tabs: JSON.stringify(tabs),
        has_next: 'false', next_page_context: '', page_context: '',
      },
      item_data_lists: {item_datas: episodeRows(pageContext).map(ip => ({item_params: ip}))},
      _nonce: nonce,
    }]}]},
  };
}

function vinfoFixture(defn, {preview = 2751, mismatch = false, subtitles = false, hls = false} = {}) {
  const ladder = LADDER;
  let entry = ladder.find(row => row.name === defn) || ladder[2];
  const vi = {
    vid: VID, fn: mismatch ? 'gzc_mismatch.mp4' : 'gzc_test_' + entry.name + '.mp4',
    fvkey: mismatch ? '' : 'VKEY_' + entry.name + '_ABCDEFGHIJKLMN',
    fs: mismatch ? 999999 : entry.fs, vw: entry.width, vh: entry.height,
    td: '2751.55', ct: 21600, br: entry.height,
    ul: {ui: [{url: hls
      ? 'https://vlive.qqvideo.tc.qq.com/Z_test/' + entry.name + '.ts.m3u8?ver=4'
      : PLAY_BASE, vt: hls ? 2803 : 203}]},
  };
  const payload = {
    dltype: 1, em: 0, exem: 0, login: 0, preview,
    fl: {cnt: ladder.length, fi: ladder.map(row => ({...row, type: 1, sl: row.name === entry.name ? 1 : 0}))},
    vl: {cnt: 1, vi: [vi]},
  };
  if (subtitles) {
    payload.sfl = {cnt: 1, fi: [{lang: 'zh-cn', url: 'https://v.qq.com/sub/test.vtt', captionType: 0}]};
  }
  return payload;
}

function introDispatch(pageParams) {
  if (pageParams.page_id === 'detail_page_introduction') {
    if (pageParams.cid === COVER) return introPayload();
    if (!pageParams.cid && pageParams.vid === SINGLE) return singleIntroPayload();
    return {ret: 0, msg: '', data: {module_list_datas: []}};
  }
  if (pageParams.page_id === 'vsite_episode_list') {
    if (pageParams.cid === COVER || pageParams.cid === 'mzc002001wf6pjn') return episodePayload(pageParams.page_context);
    if (pageParams.cid === 'mzc002002kqssyu') {
      return {ret: 0, msg: '', data: {module_list_datas: [{module_datas: [{
        module_params: {page_id: 'vsite_episode_list', tabs: '[]', has_next: 'false', next_page_context: ''},
        item_data_lists: {item_datas: [
          {item_params: {vid: 'z00335p6vbp', title: '1', play_title: '第二季 第01集', duration: '2500', is_trailer: '0'}},
          {item_params: {vid: 'k00334tnhys', title: '2', play_title: '第二季 第02集', duration: '2500', is_trailer: '0'}},
        ]},
      }]}]}};
    }
    return {ret: 0, msg: '', data: {module_list_datas: []}};
  }
  return {ret: 0, msg: '', data: {module_list_datas: []}};
}

async function makeFixture(route, {cookies = ''} = {}) {
  let hostRef = null;
  const host = createTestHost({
    manifest,
    async request(input) {
      return route(new URL(input.url), input, hostRef);
    },
  });
  hostRef = host;
  if (cookies) await host.cookies.set('https://v.qq.com/', cookies);
  const plugin = validateMethods(createPlugin(host), manifest);
  const invoke = async (method, input = {}) => validateResult(method, await plugin[method](input), manifest, input);
  return {host, plugin, invoke};
}

test('manifest: 腾讯视频插件的声明、权限与设置完整', async () => {
  assert.equal(manifest.mediaType, 'video');
  assert.deepEqual(manifest.features, [
    'browse', 'account', 'accountProfile', 'library', 'accountSync:progress', 'accountSync:history', 'danmaku',
  ]);
  for (const origin of ['https://v.qq.com', 'https://*.video.qq.com', 'https://*.tc.qq.com', 'https://*.smtcdns.com', 'https://*.qpic.cn']) {
    assert.ok(manifest.permissions.network.origins.includes(origin), origin);
  }
  const {plugin, invoke} = await makeFixture(async () => plain({}));
  const settings = await invoke('settings');
  assert.deepEqual(settings.items.map(row => row.key), ['preferredQuality', 'codecPref', 'danmakuLimit', 'homeChannel']);
  assert.equal(settings.items[0].defaultValue, 'auto');
  assert.equal(settings.items[3].defaultValue, '100101');
  const login = await invoke('loginUi');
  assert.equal(login.captureWebCookies, true);
  assert.equal(login.webLoginUrl, 'https://v.qq.com/');
  assert.equal((await invoke('profile')).loggedIn, false);
  assert.equal((await invoke('accountProfile')).signedIn, false);

  await assert.rejects(() => plugin.detail({itemId: '..bad..'}), err => err.code === 'BAD_INPUT');
  await assert.rejects(() => plugin.search({query: 'x', page: 0}), err => err.code === 'BAD_INPUT');
  assert.deepEqual(await invoke('search', {query: '', page: 1}), {items: [], nextPage: null});
});

test('发现页：频道推荐流、字段映射、翻页与频道设置', async () => {
  const seen = [];
  const {invoke} = await makeFixture(async (url, input) => {
    assert.equal(url.hostname, 'pbaccess.video.qq.com');
    assert.ok(url.pathname.endsWith('PageService/getPage'));
    assert.equal(url.searchParams.get('video_appid'), '3000010');
    assert.equal(url.searchParams.get('vversion_platform'), '2');
    assert.equal(input.method, 'POST');
    const body = JSON.parse(input.body);
    seen.push({channel: body.page_params.page_id, ctx: body.page_context});
    assert.equal(body.page_params.page_type, 'channel');
    assert.equal(body.page_params.scene, 'channel');
    if (body.page_params.page_id === '100173') {
      return plain({ret: 0, data: {CardList: [{type: 'pc_video', children_list: {list: {cards: [
        {params: {cid: 'mzc00200mp8vo9b', title: '电影频道示例', ready_image_url: 'http://tv.puui.qpic.cn/cover.jpg'}},
      ]}}}], has_next_page: false, page_context: null}});
    }
    if (body.page_context && body.page_context.cursor === 'page2') {
      return plain({ret: 0, data: {CardList: [{type: 'pc_video', children_list: {list: {cards: [
        {params: {cid: 'mzc002002kqssyu', title: '庆余年第二季', ready_image_url: 'https://vcover-hz-pic.puui.qpic.cn/cover2.jpg', main_genre: '古装', area_name: '内地'}},
      ]}}}], has_next_page: false, page_context: null}});
    }
    return plain({ret: 0, data: {CardList: [
      {type: 'pc_carousel', children_list: {list: {cards: [{params: {
        cid: COVER, title: '庆余年<em>第三季</em>', ready_image_url: 'http://tv.puui.qpic.cn/cover1.jpg',
        main_genre: '古装', area_name: '内地', type: '2',
        label_info: 'actor_detail:{actor_name:"张若昀"};actor_detail:{actor_name:"李沁"}',
      }}]}}},
      {type: 'pc_video', children_list: {list: {cards: [{params: {
        vid: SINGLE, title: '单视频片段', image_url: 'https://puui.qpic.cn/single.jpg', main_genre: '综艺', type: '10',
      }}]}}},
      {type: 'pc_video', children_list: {list: {cards: [{params: {cid: COVER, title: '重复项'}}]}}},
    ], has_next_page: true, page_context: {cursor: 'page2'}}});
  });

  const first = await invoke('latest', {page: 1});
  assert.equal(first.nextPage, 2);
  assert.deepEqual(first.items.map(row => row.id), [COVER, 'vid:' + SINGLE]);
  const cover = first.items[0];
  assert.equal(cover.title, '庆余年第三季');
  assert.equal(cover.url, 'https://v.qq.com/x/cover/' + COVER + '.html');
  assert.equal(cover.cover.url, 'https://tv.puui.qpic.cn/cover1.jpg');
  assert.deepEqual(cover.authors, ['张若昀', '李沁']);
  assert.deepEqual(cover.tags, ['古装', '内地']);
  assert.equal(cover.metadata.typeCode, '2');
  assert.equal(first.items[1].url, 'https://v.qq.com/x/page/' + SINGLE + '.html');

  const second = await invoke('latest', {page: 2});
  assert.equal(second.nextPage, null);
  assert.deepEqual(second.items.map(row => row.id), ['mzc002002kqssyu']);
  assert.deepEqual(seen.map(row => row.ctx ? row.ctx.cursor : null), [null, null, 'page2']);

  const movie = await invoke('latest', {page: 1, settings: {homeChannel: '100173'}});
  assert.equal(movie.items[0].title, '电影频道示例');
  assert.equal(seen.at(-1).channel, '100173');
});

test('搜索：字段映射、HTTPS 归一化、分页与错误隔离', async () => {
  const seen = [];
  const {invoke} = await makeFixture(async (url, input) => {
    assert.equal(url.hostname, 'pbaccess.video.qq.com');
    assert.equal(url.pathname, '/trpc.videosearch.mobile_search.MultiTerminalSearch/MbSearch');
    assert.equal(url.searchParams.get('vplatform'), '2');
    assert.equal(input.method, 'POST');
    assert.match(headerValue(input, 'Content-Type'), /application\/json/i);
    assert.equal(headerValue(input, 'Origin'), 'https://v.qq.com');
    const body = JSON.parse(input.body);
    assert.equal(body.query, '庆余年');
    assert.equal(body.version, '25071701');
    assert.equal(body.pagesize, 30);
    seen.push(body.pagenum);
    return plain({ret: 0, data: searchPayloadData(body.pagenum)});
  });

  const first = await invoke('search', {query: '庆余年', page: 1});
  assert.deepEqual(seen, [0]);
  assert.equal(first.nextPage, 2);
  assert.equal(first.items.length, 1);
  const cover = first.items[0];
  assert.equal(cover.id, 'mzc002001wf6pjn');
  assert.equal(cover.title, '庆余年第三季');
  assert.equal(cover.url, 'https://v.qq.com/x/cover/mzc002001wf6pjn.html');
  assert.equal(cover.cover.url, 'https://puui.qpic.cn/vcover_vt_pic/0/rjae621myqca41h/0');
  assert.deepEqual(cover.authors, ['测试导演']);
  assert.equal(cover.chapterCount, 46);
  assert.deepEqual(cover.tags, ['电视剧', '内地', '2026']);

  const second = await invoke('search', {query: '庆余年', page: 2});
  assert.equal(second.nextPage, null);
  assert.equal(second.items[0].id, 'mzc002002kqssyu');
  assert.equal(second.items[0].title, '庆余年第二季');

  const empty = await invoke('search', {query: '', page: 1});
  assert.deepEqual(empty, {items: [], nextPage: null});

  const failing = await makeFixture(async () => plain({ret: 10401, msg: 'denied'}));
  await assert.rejects(() => failing.plugin.search({query: '庆余年', page: 1}), err => err.code === 'HTTP_ERROR');
});

test('搜索回退：没有正片合集时才显示非解说单视频，解说片段被过滤', async () => {
  const {invoke} = await makeFixture(async (url, input) => {
    assert.ok(url.pathname.endsWith('/MbSearch'));
    const body = JSON.parse(input.body);
    if (body.query === '庆余年 解说') {
      return plain({ret: 0, data: {errcode: 0, normalList: {totalNum: 1, itemList: [
        {doc: {id: VID, dataType: 1}, videoInfo: {title: '庆余年解说：剧情解析', typeName: '综艺'}},
      ]}, areaBoxList: []}});
    }
    return plain({ret: 0, data: {errcode: 0, normalList: {totalNum: 2, itemList: [
      {doc: {id: SINGLE, dataType: 1}, videoInfo: {
        title: '脱口秀完整版', typeName: '综艺', area: '内地', actors: ['测试演员丙'],
        imgUrl: '//puui.qpic.cn/single.jpg', descrip: '完整单视频',
      }},
      {doc: {id: VID, dataType: 1}, videoInfo: {title: '脱口秀名场面片段', typeName: '综艺'}},
    ]}, areaBoxList: []}});
  });

  const fallback = await invoke('search', {query: '脱口秀完整版', page: 1});
  assert.equal(fallback.nextPage, null);
  assert.equal(fallback.items.length, 1);
  assert.equal(fallback.items[0].id, 'vid:' + SINGLE);
  assert.equal(fallback.items[0].title, '脱口秀完整版');
  assert.equal(fallback.items[0].url, 'https://v.qq.com/x/page/' + SINGLE + '.html');
  assert.equal(fallback.items[0].cover.url, 'https://puui.qpic.cn/single.jpg');
  assert.equal(fallback.items[0].credits.cast[0].name, '测试演员丙');

  const wanted = await invoke('search', {query: '庆余年 解说', page: 1});
  assert.deepEqual(wanted.items.map(row => row.title), ['庆余年解说：剧情解析']);
  assert.equal(wanted.items[0].id, 'vid:' + VID);
});

test('搜索过滤：剔除爱奇艺/优酷独占与解说合集，只保留腾讯正片', async () => {
  const {invoke} = await makeFixture(async (url, input) => {
    assert.ok(url.pathname.endsWith('/MbSearch'));
    const body = JSON.parse(input.body);
    if (body.pagenum !== 0) {
      return plain({ret: 0, data: {errcode: 0, normalList: {totalNum: 0, itemList: []}, areaBoxList: []}});
    }
    return plain({ret: 0, data: {errcode: 0, normalList: {totalNum: 0, itemList: []}, areaBoxList: [{itemList: [
      {doc: {id: 'sdp0010051ttxdf', dataType: 2}, videoInfo: {
        title: '狂飙', typeName: '电视剧', year: 2023,
        playSites: [{enName: 'qiyi', showName: '播放源', totalEpisode: 39, episodeInfoList: [{url: 'https://www.iqiyi.com/x'}]}],
      }},
      {doc: {id: 'mzc00200kqssyu', dataType: 2}, videoInfo: {
        title: '《狂飙》高启强团伙真实原型', typeName: '纪录片',
        playSites: [{enName: 'qq', showName: '腾讯视频'}],
      }},
      {doc: {id: 'mzc00200zzzzzz', dataType: 2}, videoInfo: {
        title: '狂飙', typeName: '电视剧', year: 2023,
        episodeSites: [{enName: 'qq', showName: '腾讯视频', totalEpisode: 39, episodeInfoList: []}],
        playSites: [{enName: 'qq', showName: '腾讯视频'}],
      }},
    ]}]}});
  });

  const result = await invoke('search', {query: '狂飙', page: 1});
  assert.deepEqual(result.items.map(row => row.id), ['mzc00200zzzzzz']);
  assert.equal(result.items[0].title, '狂飙');
  assert.equal(result.items[0].chapterCount, 39);
});

test('详情：合集简介、演员、封面与单视频回退', async () => {
  const requests = [];
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.includes('PageServer/GetPageData')) {
      const body = JSON.parse(input.body);
      requests.push(body.page_params);
      return plain(introDispatch(body.page_params));
    }
    return null;
  });

  const cover = await invoke('detail', {itemId: COVER});
  assert.equal(cover.id, COVER);
  assert.equal(cover.title, '庆余年');
  assert.equal(cover.description, '某大学生范闲的成长故事。');
  assert.deepEqual(cover.authors, ['张若昀', '李沁']);
  assert.equal(cover.cover.url, 'https://puui.qpic.cn/vcover_vt_pic/0/rjae621myqca41h/0');
  assert.equal(cover.chapterCount, 46);
  assert.equal(cover.metadata.typeCode, '2');
  assert.ok(cover.tags.includes('古装'));
  assert.ok(cover.tags.includes('VIP'));
  assert.equal(cover.credits.cast[1].name, '李沁');

  const single = await invoke('detail', {itemId: 'vid:' + SINGLE});
  assert.equal(single.id, 'vid:' + SINGLE);
  assert.equal(single.title, '单视频片段');
  assert.equal(single.description, '单视频的简短简介');
  assert.deepEqual(single.authors, ['测试主持']);
  assert.equal(single.url, 'https://v.qq.com/x/page/' + SINGLE + '.html');
  assert.equal(requests.at(-1).cid, '');
  assert.equal(requests.at(-1).vid, SINGLE);

  await assert.rejects(() => invoke('detail', {itemId: 'unknowncover1'}), err => err.code === 'NOT_FOUND');
});

test('选集：tab 分页、预告过滤、末页与单视频章节', async () => {
  const contexts = [];
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.includes('PageServer/GetPageData')) {
      const body = JSON.parse(input.body);
      contexts.push(body.page_params.page_context);
      return plain(introDispatch(body.page_params));
    }
    return null;
  });

  const page1 = await invoke('chapters', {itemId: COVER, page: 1});
  assert.equal(page1.nextPage, 2);
  assert.deepEqual(page1.items.map(row => row.id), ['i0032qxbi2v', 'j0032ubhl9s', 'x0032o977cc']);
  assert.equal(page1.items[0].episodeNumber, 1);
  assert.equal(page1.items[0].durationMs, 2687000);
  assert.equal(page1.items[0].cover.url, 'https://puui.qpic.cn/ep1.jpg');
  assert.equal(page1.items[0].synopsis, '第一集简介');

  const page2 = await invoke('chapters', {itemId: COVER, page: 2});
  assert.equal(page2.nextPage, null);
  assert.deepEqual(page2.items.map(row => row.id), ['k00334tnhys']);
  assert.equal(page2.items[0].title, '庆余年 第31集');
  assert.deepEqual(contexts, ['', 'TAB_PAGE_2']);

  contexts.length = 0;
  const page3 = await invoke('chapters', {itemId: COVER, page: 3});
  assert.deepEqual(page3, {items: [], nextPage: null});
  assert.deepEqual(contexts, ['', 'TAB_PAGE_2']);

  const single = await invoke('chapters', {itemId: 'vid:' + SINGLE, page: 1});
  assert.deepEqual(single.items, [{id: SINGLE, title: '正片'}]);
  assert.equal(single.nextPage, null);
});

test('播放：多画质线路、音质码率标签、试看标识、首选画质与字幕', async () => {
  const queries = [];
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.hostname === 'h5vv6.video.qq.com' && url.pathname === '/getvinfo') {
      const defn = url.searchParams.get('defn');
      queries.push({defn, vid: url.searchParams.get('vid'), cid: url.searchParams.get('cid'),
        sphls: url.searchParams.get('sphls'), dtype: url.searchParams.get('dtype'),
        spsrt: url.searchParams.get('spsrt'), ckey: url.searchParams.get('cKey')});
      assert.ok(headerValue(input, 'User-Agent').length > 0);
      return jsonp(vinfoFixture(defn, {subtitles: defn === 'shd'}));
    }
    return null;
  });

  const input = {itemId: COVER, chapterId: VID};
  const result = await invoke('resolve', input);
  assert.equal(result.kind, 'video');
  assert.deepEqual(result.sources.map(row => row.id), ['shd-avc', 'hd-avc', 'sd-avc']);
  assert.deepEqual(result.sources.map(row => row.height), [720, 486, 270]);
  assert.match(result.sources[0].label, /720P/);
  assert.match(result.sources[0].label, /63kbps/);
  assert.match(result.sources[1].label, /480P/);
  assert.equal(result.sources[0].url, PLAY_BASE + 'gzc_test_shd.mp4?vkey=VKEY_shd_ABCDEFGHIJKLMN');
  assert.equal(result.sources[0].mimeType, 'video/mp4');
  assert.equal(result.sources[0].headers.Referer, 'https://v.qq.com/');
  assert.ok(Number.isInteger(result.sources[0].expiresAt) && result.sources[0].expiresAt > Date.now());
  assert.equal(result.sources[0].trial, undefined);
  assert.equal(result.subtitles.length, 1);
  assert.deepEqual({label: result.subtitles[0].label, language: result.subtitles[0].language, mimeType: result.subtitles[0].mimeType},
    {label: '简体中文', language: 'zh-cn', mimeType: 'text/vtt'});
  const mp4Queries = queries.filter(row => row.sphls === '0');
  const hlsQueries = queries.filter(row => row.sphls === '2');
  assert.ok(mp4Queries.length >= 3);
  assert.ok(hlsQueries.length >= 3);
  assert.ok(mp4Queries.every(row => row.vid === VID && row.cid === COVER && row.dtype === '1' && row.spsrt === '2'));
  assert.ok(hlsQueries.every(row => row.vid === VID && row.cid === COVER && row.dtype === '3' && row.spsrt === '2'));
  assert.ok(queries.every(row => /^[0-9A-F]{96,}$/.test(row.ckey)));

  const preferred = await invoke('resolve', {...input, preferredLevel: '480p'});
  assert.deepEqual(preferred.sources.map(row => row.id), ['hd-avc', 'shd-avc', 'sd-avc']);
  const settingPreferred = await invoke('resolve', {...input, settings: {preferredQuality: 'sd'}});
  assert.equal(settingPreferred.sources[0].id, 'sd-avc');

  // 宿主可能把条目 ID 原样作为 chapterId（单视频常见），需兼容 vid: 前缀。
  const prefixed = await invoke('resolve', {itemId: COVER, chapterId: 'vid:' + VID});
  assert.equal(prefixed.sources[0].id, 'shd-avc');
  const singlePrefixed = await invoke('resolve', {itemId: 'vid:' + SINGLE, chapterId: 'vid:' + SINGLE});
  assert.equal(singlePrefixed.sources[0].id, 'shd-avc');
});

test('播放：合集 ID 被当作 chapterId 时自动回退到首集', async () => {
  let episodeRequests = 0;
  const {invoke} = await makeFixture(async (url, input) => {
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.includes('PageServer/GetPageData')) {
      const body = JSON.parse(input.body);
      assert.equal(body.page_params.page_id, 'vsite_episode_list');
      assert.equal(body.page_params.cid, COVER);
      episodeRequests += 1;
      return plain(introDispatch(body.page_params));
    }
    if (url.hostname === 'h5vv6.video.qq.com' && url.pathname === '/getvinfo') {
      assert.equal(url.searchParams.get('vid'), 'i0032qxbi2v');
      return jsonp(vinfoFixture(url.searchParams.get('defn')));
    }
    return null;
  });

  const result = await invoke('resolve', {itemId: COVER, chapterId: COVER});
  assert.equal(result.kind, 'video');
  assert.deepEqual(result.sources.map(row => row.id), ['shd-avc', 'hd-avc', 'sd-avc']);
  assert.equal(episodeRequests, 1);
});

test('播放：HLS 线路优先于同档 MP4，且只使用已授权 CDN', async () => {
  const {invoke} = await makeFixture(async (url) => {
    if (url.hostname === 'h5vv6.video.qq.com' && url.pathname === '/getvinfo') {
      const hls = url.searchParams.get('sphls') === '2';
      return jsonp(vinfoFixture(url.searchParams.get('defn'), {hls}));
    }
    return null;
  });

  const result = await invoke('resolve', {itemId: COVER, chapterId: VID});
  assert.deepEqual(result.sources.map(row => row.id),
    ['shd-avc-hls', 'shd-avc', 'hd-avc-hls', 'hd-avc', 'sd-avc-hls', 'sd-avc']);
  const first = result.sources[0];
  assert.equal(first.mimeType, 'application/vnd.apple.mpegurl');
  assert.equal(first.url, 'https://vlive.qqvideo.tc.qq.com/Z_test/shd.ts.m3u8?ver=4');
  assert.equal(first.headers.Referer, 'https://v.qq.com/');
  assert.match(first.label, /HLS/);
  assert.equal(first.height, 720);
  assert.equal(first.bandwidth, 500000);
  assert.ok(Number.isInteger(first.expiresAt) && first.expiresAt > Date.now());
});

test('播放：VIP 试看标记与未登录不可播内容', async () => {
  const {plugin} = await makeFixture(async url => {
    if (url.hostname === 'h5vv6.video.qq.com') {
      return jsonp(vinfoFixture(url.searchParams.get('defn'), {preview: 220}));
    }
    return null;
  });
  const trial = validateResult('resolve', await plugin.resolve({itemId: COVER, chapterId: VID}), manifest, {itemId: COVER, chapterId: VID});
  assert.equal(trial.sources.length, 3);
  assert.ok(trial.sources.every(row => row.trial === true));
  assert.ok(trial.sources.every(row => row.label.includes('试看 220 秒')));

  const blocked = await makeFixture(async url => {
    if (url.hostname === 'h5vv6.video.qq.com') {
      return jsonp(vinfoFixture(url.searchParams.get('defn'), {mismatch: true}));
    }
    return null;
  });
  await assert.rejects(
    () => blocked.plugin.resolve({itemId: COVER, chapterId: VID}),
    err => err.code === 'AUTH_REQUIRED'
  );
});

test('分享链接：封面页与单视频页解析为播放结果', async () => {
  const {plugin} = await makeFixture(async (url, input) => {
    if (url.hostname === 'pbaccess.video.qq.com') {
      const body = JSON.parse(input.body);
      return plain(introDispatch(body.page_params));
    }
    if (url.hostname === 'h5vv6.video.qq.com') {
      return jsonp(vinfoFixture(url.searchParams.get('defn')));
    }
    return null;
  });

  const fromCover = validateResult('resolveShareUrl', await plugin.resolveShareUrl({url: 'https://v.qq.com/x/cover/' + COVER + '/' + VID + '.html'}), manifest, {url: 'x'});
  assert.equal(fromCover.kind, 'video');
  assert.equal(fromCover.sources.length, 3);

  const fromVideo = validateResult('resolveShareUrl', await plugin.resolveShareUrl({url: 'https://v.qq.com/x/page/' + SINGLE + '.html'}), manifest, {url: 'x'});
  assert.equal(fromVideo.sources[0].id, 'shd-avc');

  const onlyCover = validateResult('resolveShareUrl', await plugin.resolveShareUrl({url: 'https://v.qq.com/x/cover/' + COVER + '.html'}), manifest, {url: 'x'});
  assert.equal(onlyCover.sources.length, 3);

  await assert.rejects(() => plugin.resolveShareUrl({url: 'https://example.com/x/cover/abc.html'}), err => err.code === 'BAD_INPUT');
});

test('弹幕：目录搜索、分段拉取、样式映射、去重与上限抽样', async () => {
  const {plugin, invoke} = await makeFixture(async (url, input) => {
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.endsWith('/MbSearch')) {
      return plain({ret: 0, data: searchPayloadData(0)});
    }
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.includes('PageServer/GetPageData')) {
      const body = JSON.parse(input.body);
      return plain(introDispatch(body.page_params));
    }
    if (url.hostname === 'dm.video.qq.com' && url.pathname === '/barrage/base/' + VID) {
      return plain({
        total: '0',
        segment_index: {
          '0': {segment_start: '0', segment_name: 't/v1/0/30000'},
          '30000': {segment_start: '30000', segment_name: 't/v1/30000/60000'},
        },
      });
    }
    if (url.hostname === 'dm.video.qq.com' && url.pathname === '/barrage/segment/' + VID + '/t/v1/0/30000') {
      return plain({barrage_list: [
        {id: 'c1', content: '第一条', time_offset: '0', nick: '甲', content_style: '{"color":"ff0000","position":1}'},
        {id: 'c2', content: '第二条', time_offset: '5000', content_style: '{"color":"ffffff","position":4}'},
        {id: 'c1', content: '第一条重复', time_offset: '6000', content_style: '{"color":"ff0000","position":1}'},
      ]});
    }
    if (url.hostname === 'dm.video.qq.com' && url.pathname === '/barrage/segment/' + VID + '/t/v1/30000/60000') {
      return plain({barrage_list: [
        {id: 'c3', content: '第三条', time_offset: '31000', content_style: '{"color":"00ff00","position":5}'},
        {id: 'c4', content: '第四条', time_offset: '59000', content_style: ''},
      ]});
    }
    return null;
  });

  const animes = await invoke('searchDanmaku', {query: '庆余年'});
  assert.equal(animes.animes.length, 2);
  const first = animes.animes.find(row => row.animeId === 'mzc002001wf6pjn');
  assert.equal(first.animeTitle, '庆余年第三季');
  assert.deepEqual(first.episodes.map(row => row.episodeId), ['i0032qxbi2v', 'j0032ubhl9s', 'x0032o977cc', 'k00334tnhys']);
  const filtered = await invoke('searchDanmaku', {query: '庆余年', episode: 2});
  assert.deepEqual(filtered.animes.find(row => row.animeId === 'mzc002001wf6pjn').episodes.map(row => row.episodeId), ['j0032ubhl9s']);

  const all = await invoke('getDanmaku', {episodeId: VID, settings: {danmakuLimit: '10000'}});
  assert.deepEqual(all.comments.map(row => [row.timeMs, row.text]), [
    [0, '第一条'], [5000, '第二条'], [31000, '第三条'], [59000, '第四条'],
  ]);
  assert.equal(all.comments[0].color, 0xff0000);
  assert.equal(all.comments[0].mode, 1);
  assert.equal(all.comments[0].sender, '甲');
  assert.equal(all.comments[2].color, 0x00ff00);
  assert.equal(all.comments[2].mode, 5);

  const limited = await invoke('getDanmaku', {episodeId: 'vid:' + VID, settings: {danmakuLimit: '2'}});
  assert.equal(limited.comments.length, 2);
  assert.deepEqual(limited.comments.map(row => row.timeMs), [0, 31000]);
});

test('账号：登录态 Cookie、资料卡、观看历史与进度写入', async () => {
  const historyRequests = [];
  const syncRequests = [];
  const {plugin, invoke, host} = await makeFixture(async (url, input) => {
    if (url.hostname === 'vip.video.qq.com' && url.pathname.endsWith('/GetVipUserInfoH5')) {
      return plain({vip: 1, svip_info: {vip: 1}});
    }
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.endsWith('/GetList')) {
      const body = JSON.parse(input.body);
      historyRequests.push({query: url.search, body, header: headerValue(input, 'Trpc-Trans-Info')});
      if (body.page_context && body.page_context.cursor === 'c2') {
        return plain({ret: 0, data: {msgs: [{
          msg: {cid: '', vid: SINGLE, video_time: 30, view_date: 1798191999, record_id: 'r2', scene: 0},
          poster: {title: '单视频片段', image_url: 'http://puui.qpic.cn/single.jpg', video_duration: 120},
          union_datas: [{table_id: 2003, fields: {type: '10'}}],
        }], has_next: false, page_context: null}});
      }
      return plain({ret: 0, data: {msgs: [
        {msg: {cid: COVER, vid: VID, video_time: 600, view_date: 1798191924, record_id: 'r1', scene: 0}, poster: {series_title: '庆余年', title: '第2集', image_url: IMAGE, video_duration: 2751}, union_datas: [{table_id: 2003, fields: {type: '2'}}]},
        {msg: {cid: 'mzc002002kqssyu', vid: 'z00335p6vbp', video_time: 100, view_date: 1798191800, record_id: 'r0'}, poster: {series_title: '庆余年第二季', title: '第1集', image_url: IMAGE, video_duration: 2687}},
      ], has_next: true, page_context: {cursor: 'c2'}}});
    }
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.endsWith('/AddOrUpdate')) {
      const body = JSON.parse(input.body);
      syncRequests.push({query: url.search, body, header: headerValue(input, 'Trpc-Trans-Info')});
      return plain({ret: 0, data: {}});
    }
    return null;
  }, {cookies: 'vqq_vusession=session-token; vqq_vuserid=123456'});

  const profile = await invoke('profile');
  assert.equal(profile.loggedIn, true);
  const rich = await invoke('accountProfile');
  assert.equal(rich.signedIn, true);
  assert.equal(rich.handle, '123456');
  assert.equal(rich.vipActive, true);
  assert.equal(rich.tierLabel, 'VIP / SVIP');

  const page1 = await invoke('library', {page: 1});
  assert.equal(page1.items.length, 2);
  assert.equal(page1.nextPage, 2);
  assert.equal(page1.items[0].id, COVER);
  assert.equal(page1.items[0].cover.url, 'https://puui.qpic.cn/vcover_vt_pic/0/rjae621myqca41h/0');
  assert.equal(page1.items[0].metadata.watchedSeconds, '600');
  assert.equal(page1.items[0].metadata.recordId, 'r1');
  assert.ok(historyRequests[0].query.includes('video_appid=1200022'));
  assert.equal(historyRequests[0].body.scene, 2);
  assert.ok(historyRequests[0].header.includes('history_head'));

  const page2 = await invoke('library', {page: 2});
  assert.equal(page2.nextPage, null);
  assert.equal(page2.items[0].id, 'vid:' + SINGLE);
  assert.equal(page2.items[0].url, 'https://v.qq.com/x/page/' + SINGLE + '.html');
  assert.equal(historyRequests[2].body.page_context.cursor, 'c2');

  const synced = await invoke('syncAccountState', {
    event: 'progress', media: 'video', itemId: COVER, chapterId: VID, positionMs: 123400, durationMs: 2751550,
  });
  assert.equal(synced.ok, true);
  assert.equal(synced.synced, true);
  assert.equal(syncRequests.length, 1);
  assert.ok(syncRequests[0].query.includes('video_appid=3000010'));
  assert.equal(syncRequests[0].query.includes('vversion_name=8.2.95'), true);
  assert.ok(syncRequests[0].header.includes('history_head'));
  const msg = syncRequests[0].body.msgs[0];
  assert.deepEqual({scene: msg.scene, cid: msg.cid, vid: msg.vid, video_time: msg.video_time, play_from: msg.play_from},
    {scene: 0, cid: COVER, vid: VID, video_time: 123, play_from: 2});
  assert.ok(Number.isInteger(msg.view_date) && msg.view_date > 1700000000);

  const singleSync = await invoke('syncAccountState', {
    event: 'history', media: 'video', itemId: 'vid:' + SINGLE, progress: 0.5, durationMs: 120000,
  });
  assert.equal(singleSync.synced, true);
  const singleMsg = syncRequests[1].body.msgs[0];
  assert.equal(singleMsg.cid, '');
  assert.equal(singleMsg.vid, SINGLE);
  assert.equal(singleMsg.video_time, 60);

  const ignored = await invoke('syncAccountState', {event: 'favorite', media: 'video', itemId: COVER, chapterId: VID});
  assert.equal(ignored.ok, true);
  assert.equal(ignored.synced, false);

  await invoke('logout');
  assert.equal((await invoke('profile')).loggedIn, false);
  await assert.rejects(() => plugin.library({page: 1}), err => err.code === 'AUTH_REQUIRED');
  await assert.rejects(
    () => plugin.syncAccountState({event: 'progress', media: 'video', itemId: COVER, chapterId: VID, positionMs: 1}),
    err => err.code === 'AUTH_REQUIRED'
  );
});

test('账号：历史接口拒绝非白名单请求头时自动去掉自定义头重试', async () => {
  const seen = [];
  let hostRef = null;
  const host = createTestHost({
    manifest,
    async request(input) {
      const url = new URL(input.url);
      if (url.pathname.endsWith('/AddOrUpdate')) {
        seen.push(headerValue(input, 'Trpc-Trans-Info'));
        if (seen.length === 1) throw hostRef.error('PERMISSION_DENIED', '请求头不受支持');
        return plain({ret: 0, data: {}});
      }
      return null;
    },
  });
  hostRef = host;
  await host.cookies.set('https://v.qq.com/', 'vqq_vusession=session-token');
  const plugin = validateMethods(createPlugin(host), manifest);
  const result = validateResult('syncAccountState', await plugin.syncAccountState({
    event: 'progress', media: 'video', itemId: COVER, chapterId: VID, positionMs: 5000,
  }), manifest, {event: 'progress'});
  assert.equal(result.ok, true);
  assert.equal(result.synced, true);
  assert.equal(seen.length, 2);
  assert.ok(seen[0].includes('history_head'));
  assert.equal(seen[1], '');
});

test('错误归类：AUTH_REQUIRED 与历史接口失效', async () => {
  const {plugin} = await makeFixture(async url => {
    if (url.hostname === 'pbaccess.video.qq.com' && url.pathname.endsWith('/GetList')) {
      return plain({ret: 15006, msg: 'unknow error.'});
    }
    return null;
  }, {cookies: 'vqq_vusession=session-token'});
  await assert.rejects(() => plugin.library({page: 1}), err => err.code === 'AUTH_REQUIRED');

  const bad = await makeFixture(async url => {
    if (url.hostname === 'h5vv6.video.qq.com') {
      return jsonp({em: 94, vl: {vi: []}});
    }
    return null;
  });
  await assert.rejects(
    () => bad.plugin.resolve({itemId: COVER, chapterId: VID}),
    err => err.code === 'RATE_LIMITED' && /设备/.test(err.message)
  );
});
