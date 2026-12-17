import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '@/index.css'
import { startPrivacyBlur } from '@/lib/privacy-blur'

// 자리 비움 가리기(단가·거래처): 모든 창에서
startPrivacyBlur()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
