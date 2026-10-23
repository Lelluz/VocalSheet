import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readMusixmatchPage } from '../extension/musixmatch/page-data.js';
import { getLyricsPath, isLocalApp, requestTarget } from '../extension/musixmatch/policy.js';

const track = {track_id:42,artist_id:21,commontrack_id:84,track_name:'Brano',artist_name:'Artista',track_length:200,album_name:'Album',album_coverart_350x350:'https://example.com/cover.jpg',secret:'never-export'};
const searchData = {userGet:{secret:'never-export'},openSearch:{data:{opensearchTrackSearch:{header:{status_code:200},body:{tracks:[track],bestMatch:track}}}}};

test('extension only allows loopback apps and fixed Musixmatch search/lyrics destinations', () => {
  for (const value of ['http://127.0.0.1:5173/','http://localhost:3000/','http://127.0.0.1:4567/']) assert.equal(isLocalApp(value),true);
  for (const value of ['https://example.com/','http://127.0.0.1.example.com/','http://user@localhost:3000/','file:///app.html']) assert.equal(isLocalApp(value),false);
  assert.equal(requestTarget('SEARCH',{title:' Fever & altro ',artist:' Artista '}),'https://www.musixmatch.com/search?query=Fever+%26+altro+Artista');
  assert.equal(requestTarget('LYRICS',{path:'/lyrics/21/84'}),'https://www.musixmatch.com/lyrics/21/84');
  assert.equal(getLyricsPath('https://www.musixmatch.com/lyrics/Artist/Song?utm_source=test'),'/lyrics/Artist/Song');
  for (const path of ['https://example.com/lyrics/A/B','//example.com/lyrics/A/B','/lyrics/A/B/edit','/lyrics/A%2FB/C','/lyrics/A%5CB/C']) assert.throws(() => requestTarget('LYRICS',{path}));
  assert.throws(() => requestTarget('SEARCH',{title:' ',artist:''}));
  assert.throws(() => requestTarget('SEARCH',{title:{},artist:''}));
  assert.throws(() => requestTarget('COOKIES'));
});

test('extension exports normalized search fields and never exports auth or arbitrary website fields', () => {
  const result = readMusixmatchPage('SEARCH','',searchData);
  assert.equal(result.ok,true);
  assert.equal(result.data.tracks.length,1);
  assert.equal(result.data.tracks[0].lyricsPath,'/lyrics/21/84');
  assert.equal(Object.hasOwn(result.data.tracks[0], 'duration'), false);
  assert.equal(Object.hasOwn(result.data.tracks[0], 'bpm'), false);
  assert.equal(Object.hasOwn(result.data.tracks[0], 'key'), false);
  assert.equal(Object.hasOwn(result.data.tracks[0], 'notes'), false);
  assert.doesNotMatch(JSON.stringify(result),/never-export|userGet/);
  const data = structuredClone(searchData);
  data.openSearch.data.opensearchTrackSearch.body.tracks = [];
  data.openSearch.data.opensearchTrackSearch.body.bestMatch = null;
  assert.deepEqual(readMusixmatchPage('SEARCH','',data).data,{tracks:[]});
});

test('isolated-world page reader checks URL and preserves lyrics and attribution', () => {
  const data = {trackInfo:{data:{lyrics:{body:'Una riga\n\nÈ così & <ancora>',copyright:'© Autore',lyricsUser:{token:'never-export'}},track:{}}}};
  const dom = new JSDOM('<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({props:{pageProps:{auth:{userToken:'never-export'},data}}}) + '</script>', {url:'https://www.musixmatch.com/lyrics/21/84'});
  const previousDocument = globalThis.document;
  const previousLocation = globalThis.location;
  globalThis.document = dom.window.document;
  globalThis.location = dom.window.location;
  try {
    const result = readMusixmatchPage('LYRICS',dom.window.location.href);
    assert.deepEqual(result,{ok:true,data:{lyrics:'Una riga\n\nÈ così & <ancora>',copyright:'© Autore',partial:false}});
    assert.equal(readMusixmatchPage('LYRICS','https://www.musixmatch.com/lyrics/21/85').error.code,'PAGE_CHANGED');
    dom.window.document.getElementById('__NEXT_DATA__').remove();
    assert.equal(readMusixmatchPage('LYRICS',dom.window.location.href).error.code,'SITE_UNAVAILABLE');
    assert.equal(readMusixmatchPage('LYRICS','',{trackInfo:{data:{lyrics:{body:'Preview'},track:{hasPreReleaseRestricted:true}}}}).error.code,'LYRICS_UNAVAILABLE');
  } finally {
    globalThis.document = previousDocument;
    globalThis.location = previousLocation;
    dom.window.close();
  }
});

test('canonical lyrics redirects require the same track and export only normalized metadata', () => {
  const data = {trackInfo:{data:{track:{...track,album_coverart_350x350:'https://s.mxmcdn.net/album.png'},lyrics:{body:'Riga di prova',copyright:'© Autore',token:'never-export'}}}};
  const dom = new JSDOM('<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({props:{pageProps:{data}}}) + '</script>', {url:'https://www.musixmatch.com/lyrics/Artista/Brano'});
  const previousDocument = globalThis.document;
  const previousLocation = globalThis.location;
  globalThis.document = dom.window.document; globalThis.location = dom.window.location;
  try {
    const result = readMusixmatchPage('LYRICS', 'https://www.musixmatch.com/lyrics/21/84', null, 42);
    assert.equal(result.ok, true);
    assert.equal(result.data.track.lyricsPath, '/lyrics/Artista/Brano');
    assert.equal(result.data.track.title, 'Brano');
    assert.equal(result.data.track.trackId, 42);
    assert.equal(Object.hasOwn(result.data.track, 'duration'), false);
    assert.equal(Object.hasOwn(result.data.track, 'bpm'), false);
    assert.doesNotMatch(JSON.stringify(result), /never-export|token|secret/);
    assert.equal(readMusixmatchPage('LYRICS', 'https://www.musixmatch.com/lyrics/21/84', undefined, 43).error.code, 'TRACK_MISMATCH');
    assert.equal(readMusixmatchPage('LYRICS', 'https://www.musixmatch.com/lyrics/21/84').ok, true);
    assert.equal(readMusixmatchPage('LYRICS', 'https://www.musixmatch.com/lyrics/21/85').error.code, 'PAGE_CHANGED');
  } finally {
    globalThis.document = previousDocument; globalThis.location = previousLocation; dom.window.close();
  }
});

test('lyrics page camelCase metadata supports canonical redirects without leaking user data', () => {
  const data = {trackInfo:{data:{track:{id:42,artistId:21,commonTrackId:84,name:'Brano',artistName:'Artista',albumName:'Album',coverImageHD:'https://s.mxmcdn.net/album.png',performersTagging:{secret:'never-export'}},lyrics:{body:'È così 🌟',lyricsUser:{token:'never-export'}}}}};
  const dom = new JSDOM('<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({props:{pageProps:{data}}}) + '</script>', {url:'https://www.musixmatch.com/lyrics/Artista/Brano'});
  const previousDocument = globalThis.document; const previousLocation = globalThis.location;
  globalThis.document = dom.window.document; globalThis.location = dom.window.location;
  try {
    const result = readMusixmatchPage('LYRICS', 'https://www.musixmatch.com/lyrics/21/84', null, 42);
    assert.equal(result.ok, true); assert.equal(result.data.lyrics, 'È così 🌟');
    assert.equal(result.data.track.title, 'Brano'); assert.equal(result.data.track.cover, 'https://s.mxmcdn.net/album.png');
    assert.equal(readMusixmatchPage('LYRICS', 'https://www.musixmatch.com/lyrics/21/84').ok, true);
    assert.doesNotMatch(JSON.stringify(result), /never-export|lyricsUser|performersTagging/);
  } finally {
    globalThis.document = previousDocument; globalThis.location = previousLocation; dom.window.close();
  }
});
