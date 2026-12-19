import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
 plugins:[react()],
 build:{outDir:'web',emptyOutDir:true,target:'es2020'},
 server:{host:'127.0.0.1',proxy:{'/api':{target:'http://127.0.0.1:8732',changeOrigin:true,configure(proxy){proxy.on('proxyReq',req=>req.removeHeader('origin'))}}}}
})
