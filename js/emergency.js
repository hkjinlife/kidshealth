// 실시간 소아응급실 병상·공지, 달빛어린이병원, 영업 중 약국 조회 및 전국 병원명 검색 모듈
import { state } from './store.js';
import * as gd from './gdrive.js';
import { CONFIG } from './config.js';

export const emState = {
  loading: false,
  error: '',
  data: null,
  coords: null, // { lat, lon, label, isGps }
  lastFetchedAt: '',
  searchQuery: '',
  searchLoading: false,
  searchError: '',
  searchData: null,
};

export function getCurrentGps() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('이 브라우저에서는 GPS 위치 기능을 지원하지 않습니다.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: Number(pos.coords.latitude.toFixed(6)),
        lon: Number(pos.coords.longitude.toFixed(6)),
        label: '현재 내 위치 (GPS)',
        isGps: true,
      }),
      (err) => {
        const msg = err.code === 1
          ? '위치 권한이 거부되어 기본 위치로 조회합니다.'
          : 'GPS 신호 지연으로 기본 위치로 조회합니다.';
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 },
    );
  });
}

function resolveEndpointBase() {
  const host = window.location.hostname;
  const custom = (state.data?.settings?.proxyUrl || gd.drive.workerUrl || '').trim().replace(/\/+$/, '');
  if (host === 'localhost' || host === '127.0.0.1') {
    return `${window.location.origin}/api/emergency`;
  }
  if (custom) return custom;
  return (CONFIG.defaultWorkerUrl || '').trim().replace(/\/+$/, '');
}

function buildApiHeaders() {
  const headers = {};
  const key = (state.data?.settings?.nmcServiceKey || '').trim();
  if (key) headers['X-Nmc-Key'] = key;
  if (gd.drive.passcode) headers['X-App-Passcode'] = gd.drive.passcode;
  return headers;
}

export async function fetchEmergencyInfo({ useGps = true } = {}) {
  const endpoint = resolveEndpointBase();
  if (!endpoint) {
    emState.error = 'SETUP_NEEDED';
    return null;
  }

  emState.loading = true;
  emState.error = '';

  let coords = emState.coords;
  if (useGps) {
    try {
      coords = await getCurrentGps();
      emState.coords = coords;
    } catch (gpsErr) {
      coords = {
        lat: Number(state.data?.settings?.defaultLat) || 37.5665,
        lon: Number(state.data?.settings?.defaultLon) || 126.9780,
        label: `${state.data?.settings?.defaultAreaLabel || '기본 위치'}`,
        isGps: false,
        gpsNotice: gpsErr.message,
      };
      emState.coords = coords;
    }
  } else if (!coords) {
    coords = {
      lat: Number(state.data?.settings?.defaultLat) || 37.5665,
      lon: Number(state.data?.settings?.defaultLon) || 126.9780,
      label: state.data?.settings?.defaultAreaLabel || '기본 위치',
      isGps: false,
    };
    emState.coords = coords;
  }

  try {
    const u = new URL(endpoint, window.location.origin);
    u.searchParams.set('lat', String(coords.lat));
    u.searchParams.set('lon', String(coords.lon));

    const resp = await fetch(u.toString(), { headers: buildApiHeaders() });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.ok) {
      throw new Error(json?.error || `응급의료 데이터를 불러오지 못했습니다 (${resp.status})`);
    }
    emState.data = json;
    emState.lastFetchedAt = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return json;
  } catch (e) {
    emState.error = e.message || '실시간 조회 중 오류가 발생했습니다.';
    return null;
  } finally {
    emState.loading = false;
  }
}

export async function searchEmergencyInfo(query) {
  const q = String(query || '').trim();
  emState.searchQuery = q;
  if (!q) {
    emState.searchData = null;
    emState.searchError = '';
    return null;
  }

  const endpoint = resolveEndpointBase();
  if (!endpoint) {
    emState.searchError = '중계 주소가 설정되지 않았습니다.';
    return null;
  }

  emState.searchLoading = true;
  emState.searchError = '';
  try {
    const lat = emState.coords?.lat || Number(state.data?.settings?.defaultLat) || 37.5665;
    const lon = emState.coords?.lon || Number(state.data?.settings?.defaultLon) || 126.9780;
    const u = new URL(endpoint, window.location.origin);
    u.searchParams.set('mode', 'search');
    u.searchParams.set('q', q);
    u.searchParams.set('lat', String(lat));
    u.searchParams.set('lon', String(lon));

    const resp = await fetch(u.toString(), { headers: buildApiHeaders() });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.ok) {
      throw new Error(json?.error || `병원 검색에 실패했습니다 (${resp.status})`);
    }
    emState.searchData = json;
    return json;
  } catch (e) {
    emState.searchError = e.message || '검색 중 오류가 발생했습니다.';
    return null;
  } finally {
    emState.searchLoading = false;
  }
}

export function clearEmergencySearch() {
  emState.searchQuery = '';
  emState.searchData = null;
  emState.searchError = '';
  emState.searchLoading = false;
}

export function buildNavLinks(item) {
  const name = encodeURIComponent(item.name || '병원');
  const addr = encodeURIComponent(`${item.name || ''} ${item.addr || ''}`.trim());
  const lat = item.lat;
  const lon = item.lon;
  return {
    tel: item.tel ? `tel:${String(item.tel).replace(/[^0-9]/g, '')}` : '',
    tmap: lat && lon ? `tmap://route?goalname=${name}&goalx=${lon}&goaly=${lat}` : '',
    naver: `https://map.naver.com/p/search/${addr}`,
    kakao: lat && lon ? `https://map.kakao.com/link/to/${name},${lat},${lon}` : `https://map.kakao.com/link/search/${name}`,
  };
}
