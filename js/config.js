// 클라우드 연동 설정
// 1. 방식 B (권장): Cloudflare Worker 게이트웨이 + Google 서비스 계정 + 부부 전용 접속 암호 (평생 로그인 풀림 없음, 다중 앱 재사용 가능)
// 2. 보조 호환: 기존 Google OAuth Picker 방식도 폴백으로 유지
export const CONFIG = {
  appId: 'health',
  defaultWorkerUrl: 'https://kids-health-proxy.hk-jin-life.workers.dev',
  googleClientId: '1044656561346-irtkvvkjn6jbc2kf82pfqm2dqr4li7pg.apps.googleusercontent.com',
  googleApiKey: 'AIzaSyChfQCzgwyo3aCJIQyURiP0mpY66sxA1jw',
};

try {
  const saved = JSON.parse(localStorage.getItem('kidshealth.gdrive.config') || 'null');
  if (saved?.googleClientId) CONFIG.googleClientId = saved.googleClientId;
  if (saved?.googleApiKey) CONFIG.googleApiKey = saved.googleApiKey;
  if (saved?.defaultWorkerUrl) CONFIG.defaultWorkerUrl = saved.defaultWorkerUrl;
} catch { /* 저장소를 못 쓰는 환경 */ }
