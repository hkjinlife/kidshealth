// 실시간 소아응급실 병상·공지, 달빛어린이병원, 영업 중 약국 조회 모듈
import { state } from './store.js';

export const emState = {
  loading: false,
  error: '',
  data: null,
  coords: null, // { lat, lon, label, isGps }
  lastFetchedAt: '',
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
          ? '위치 권한이 거부되었습니다. 사파리 설정에서 위치 접근을 허용하거나 기본 위치로 조회하세요.'
          : '현재 GPS 위치를 가져오지 못했습니다.';
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}

function resolveEndpointBase() {
  const custom = (state.data?.settings?.proxyUrl || '').trim().replace(/\/+$/, '');
  if (custom) return custom;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return `${window.location.origin}/api/emergency`;
  }
  return '';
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
      // GPS 실패 시 저장된 기본 좌표(집 근처)로 자동 폴백
      coords = {
        lat: Number(state.data?.settings?.defaultLat) || 37.5665,
        lon: Number(state.data?.settings?.defaultLon) || 126.9780,
        label: `${state.data?.settings?.defaultAreaLabel || '기본 위치'} (GPS 미사용)`,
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

    const headers = {};
    const key = (state.data?.settings?.nmcServiceKey || '').trim();
    if (key) headers['X-Nmc-Key'] = key;

    const resp = await fetch(u.toString(), { headers });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.ok) {
      throw new Error(json?.error || `응급의료 데이터를 불러오지 못했습니다 (${resp.status})`);
    }
    emState.data = json;
    emState.lastFetchedAt = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return json;
  } catch (e) {
    emState.error = e.message || '실시간 조회 중 오류가 발생했습니다.';
    return null;
  } finally {
    emState.loading = false;
  }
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
