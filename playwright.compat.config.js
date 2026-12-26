import {defineConfig} from '@playwright/test'
const live=process.env.SIMULATION_URL
export default defineConfig({
  testDir:'./tests',testMatch:'**/*.compat.js',timeout:120000,workers:1,reporter:'list',
  use:{baseURL:live || 'http://127.0.0.1:4188/',viewport:{width:390,height:844},
    reducedMotion:'reduce',screenshot:'only-on-failure'},
  projects:[
    {name:'Chromium',use:{browserName:'chromium',isMobile:true,hasTouch:true,launchOptions:{args:['--enable-unsafe-swiftshader']}}},
    {name:'WebKit',use:{browserName:'webkit',isMobile:true,hasTouch:true}},
    // Firefox does not support Playwright's isMobile emulation flag.
    {name:'Firefox',use:{browserName:'firefox',hasTouch:false}},
  ],
  ...(!live && {webServer:{command:'npm run preview -- --port 4188 --strictPort',url:'http://127.0.0.1:4188/',timeout:25000}}),
})
