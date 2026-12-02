// 구글 드라이브 연동 설정 (자산관리 앱과 동일한 Google Cloud OAuth 프로젝트 재사용).
// https://hkjinlife.github.io/* 도메인 및 부부 구글 계정이 이미 승인되어 있어 별도 콘솔 설정 없이 바로 작동한다.
export const CONFIG = {
  googleClientId: '1044656561346-irtkvvkjn6jbc2kf82pfqm2dqr4li7pg.apps.googleusercontent.com',
  googleApiKey: 'AIzaSyChfQCzgwyo3aCJIQyURiP0mpY66sxA1jw',
};

try {
  const saved = JSON.parse(localStorage.getItem('kidshealth.gdrive.config') || 'null');
  if (saved?.googleClientId) CONFIG.googleClientId = saved.googleClientId;
  if (saved?.googleApiKey) CONFIG.googleApiKey = saved.googleApiKey;
} catch { /* 저장소를 못 쓰는 환경 */ }
