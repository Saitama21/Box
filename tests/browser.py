"""Chromium integration suite; run against localhost /Box/ using Playwright.
Environment CHROMIUM_PATH and CAPITAL_URL override defaults. Synthetic data only."""
import os,json,time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
BASE=os.environ.get('CAPITAL_URL','http://127.0.0.1:8765/Box/')
BIN=os.environ.get('CHROMIUM_PATH','/tmp/capital-chromium/chromium')
OUTPUT=Path(os.environ.get('CAPITAL_QA_OUTPUT','/tmp/capital-qa'));OUTPUT.mkdir(parents=True,exist_ok=True)
def ck(cond,msg):
    assert cond,msg
    print('PASS',msg,flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=BIN,args=['--no-sandbox','--disable-gpu'])
    ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=3,is_mobile=True,has_touch=True,accept_downloads=True)
    page=ctx.new_page(); errors=[]; outside=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:outside.append(r.url) if not r.url.startswith(BASE) and not r.url.startswith('blob:') else None)
    page.on('dialog',lambda d:d.accept())
    page.goto(BASE,wait_until='networkidle');expect(page.locator('#offline-status')).to_have_attribute('data-ready','true',timeout=30000)
    ck(page.locator('h1').inner_text()=='Обзор бюджета','home + verified active/offline cache')
    page.get_by_label('Ежемесячный доход',exact=True).fill('30000');page.get_by_label('Ежемесячный доход',exact=True).press('Tab')
    expect(page.locator('.hero-value')).to_contain_text('6')
    state=lambda:page.evaluate("JSON.parse(localStorage.getItem('capital:state:v1'))")
    ck(state()['settings']['income']==3000000 and state()['settings']['savings']==600000,'income initializes 20% savings and two salary amounts')
    page.get_by_label('Процент накоплений',exact=True).evaluate("(e)=>{e.value='25';e.dispatchEvent(new Event('input',{bubbles:true}))}")
    ck(state()['settings']['savings']==750000,'range recalculates')
    page.get_by_label('Сумма накоплений',exact=True).fill('7000.25');page.get_by_label('Сумма накоплений',exact=True).press('Tab')
    ck(state()['settings']['savings']==700025,'amount synced to percentage exactly')
    page.get_by_label('Пассивный доход',exact=True).fill('10000');page.get_by_label('Пассивный доход',exact=True).press('Tab')
    ck(state()['settings']['passive']==1000000,'passive income persists')
    # Invalid negative income is rejected, saved value unchanged.
    page.get_by_label('Ежемесячный доход',exact=True).fill('-10');page.get_by_label('Ежемесячный доход',exact=True).press('Tab')
    ck(state()['settings']['income']==3000000,'invalid income rejected')
    page.get_by_label('Главная',exact=True).click()
    expect(page.locator("#toast")).to_be_hidden(timeout=10000)
    # Layout check each screen with synthetic values.
    for width in [375,393,430,768,1200]:
        page.set_viewport_size({'width':width,'height':852})
        for key,name in [('home','Главная'),('goals','Цели'),('history','История'),('plans','Планы'),('profile','Профиль')]:
            page.get_by_label(name,exact=True).click();page.wait_for_timeout(80)
            rect=page.evaluate("""()=>{const d=document.querySelector('.dock').getBoundingClientRect(),s=getComputedStyle(document.querySelector('.dock'));return {w:d.width,h:d.height,left:d.left,b:innerHeight-d.bottom,scroll:document.documentElement.scrollWidth,vw:innerWidth,parent:document.querySelector('.dock').parentElement.tagName,position:s.position};}""")
            ck(abs(rect['w']-width*.87)<1 and abs(rect['h']-68)<1 and abs(rect['b']-2)<1 and abs(rect['left']-(width-rect['w'])/2)<1 and rect['parent']=='BODY' and rect['position']=='fixed' and rect['scroll']<=rect['vw'],f'{width}px {key}: dock geometry + no horizontal overflow')
            if width==393:page.screenshot(path=str(OUTPUT/f'{key}.png'))
    page.set_viewport_size({'width':393,'height':852});old=state()
    ctx.set_offline(True);page.close();page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(BASE,wait_until='load')
    expect(page.locator('#offline-status')).to_have_attribute('data-ready','true',timeout=15000)
    ck(state()==old,'new page cold offline navigation, data retained')
    for name in ['Цели','История','Планы','Профиль','Главная']:page.get_by_label(name,exact=True).click();expect(page.locator('main h1')).to_be_visible()
    page.get_by_label('Сумма накоплений',exact=True).fill('6500');page.get_by_label('Сумма накоплений',exact=True).press('Tab')
    ck(state()['settings']['savings']==650000,'main calculator works offline')
    page.reload(wait_until='load');ck(state()['settings']['savings']==650000,'offline reload persistence')
    ck(not errors,f'no page errors: {errors}')
    ck(not outside,f'no external requests: {outside}')
    ctx.close();browser.close()
