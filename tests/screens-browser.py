from playwright.sync_api import sync_playwright
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import os, threading, json, re
from pathlib import Path
root=Path(__file__).resolve().parent.parent
screenshot_dir=os.environ.get('CAPITAL_SCREENSHOTS')
if screenshot_dir: Path(screenshot_dir).mkdir(parents=True,exist_ok=True)
def screenshot(page,name):
    if screenshot_dir:
        page.locator('#toast').wait_for(state='hidden')
        page.screenshot(path=str(Path(screenshot_dir)/f'{name}.png'),full_page=True)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=os.environ.get('CAPITAL_TEST_URL') or 'http://127.0.0.1:'+str(server.server_port)+'/'
with sync_playwright() as p:
  launch={'headless':True}
  if os.environ.get('CAPITAL_CHROMIUM'): launch['executable_path']=os.environ['CAPITAL_CHROMIUM']
  browser=p.chromium.launch(**launch,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
  ctx=browser.new_context(viewport={'width':393,'height':852},device_scale_factor=3,accept_downloads=True)
  page=ctx.new_page()
  errs=[]
  page.on('pageerror', lambda e: errs.append(str(e)))
  page.on('dialog', lambda d:d.accept())
  page.set_default_timeout(10000)
  page.goto(url)
  page.locator('#offline-status[data-ready="true"]').wait_for(timeout=30000)
  ctx.set_offline(True)
  print("PASS main CRUD suite runs entirely offline after verified cache")
  page.get_by_role('button',name='Профиль',exact=True).click()
  page.get_by_role('heading',name='Профиль',exact=True).wait_for()
  page.get_by_label('Ежемесячный доход, ₴').fill('2000')
  page.get_by_label('План накоплений, ₴').fill('500')
  page.get_by_label(re.compile('Начальный фактический капитал')).fill('100')
  page.get_by_label('Желаемый пассивный доход, ₴/мес.').fill('2000')
  page.get_by_role('button',name='Сохранить настройки').click()
  def state():
    return page.evaluate("JSON.parse(localStorage.getItem('capital:state:v1'))")
  assert state()['settings']['income']==200000
  assert state()['settings']['savings']==50000
  assert sum(x['amount'] for x in state()['settings']['salary'])==200000
  print('PASS profile edits and salary synchronization')
  page.get_by_role('button',name='Цели',exact=True).click()
  page.get_by_role('heading',name='Цели',exact=True).wait_for()
  page.get_by_text('＋ Новая цель',exact=True).click()
  page.get_by_label('Название цели').fill('Тестовый отпуск')
  page.get_by_label('Целевая сумма, ₴').fill('1234.56')
  page.get_by_role('button',name='Создать цель').click()
  assert len(state()['goals'])==1
  assert state()['goals'][0]['target']==123456
  page.get_by_text('Пополнить',exact=True).click()
  page.get_by_label(re.compile('Сумма пополнения')).fill('10.12')
  page.get_by_role('button',name='Пополнить цель').click()
  assert state()['transactions'][0]['amount']==1012
  assert state()['transactions'][0]['goalId']==state()['goals'][0]['id']
  page.get_by_text('Редактировать',exact=True).click()
  page.get_by_label('Название цели').last.fill('Новая цель')
  page.get_by_role('button',name='Сохранить изменения').click()
  assert state()['goals'][0]['name']=='Новая цель'
  screenshot(page,'goals-populated')
  print('PASS goal create/top-up/edit')
  page.get_by_role('button',name='История',exact=True).click()
  page.get_by_role('heading',name='История',exact=True).wait_for()
  page.get_by_text('＋ Новая операция',exact=True).click()
  page.get_by_label('Тип операции').first.select_option('expense')
  page.get_by_label('Сумма, ₴',exact=True).first.fill('9.87')
  page.get_by_label('Комментарий').first.fill('Синтетический расход')
  page.get_by_role('button',name='Добавить операцию').click()
  assert state()['transactions'][-1]['amount']==987
  page.get_by_label('Фильтр',exact=True).select_option('expense')
  assert page.get_by_text('Синтетический расход',exact=True).is_visible()
  page.get_by_text('Редактировать',exact=True).click()
  page.get_by_label('Сумма, ₴',exact=True).last.fill('8.76')
  page.get_by_role('button',name='Сохранить изменения').click()
  assert state()['transactions'][-1]['amount']==876
  screenshot(page,'history-populated')
  page.get_by_label('Фильтр',exact=True).select_option('expense')
  page.get_by_role('button',name='Удалить',exact=True).click()
  assert len(state()['transactions'])==1
  print('PASS history add/filter/edit/delete')
  page.get_by_role('button',name='Планы',exact=True).click()
  page.get_by_role('heading',name='Планы',exact=True).wait_for()
  page.get_by_label('День выплаты 1').fill('1')
  page.get_by_label('Сумма 1, ₴').fill('1100')
  page.get_by_label('Сумма 2, ₴').fill('1200')
  page.get_by_label('Ежемесячно откладывать, ₴').fill('100')
  page.get_by_role('button',name='Сохранить план').click()
  assert state()['settings']['income']==230000
  assert state()['settings']['savings']==10000
  assert len(state()['transactions'])==1
  page.get_by_role('button',name='Получено',exact=True).first.click()
  assert len(state()['transactions'])==2
  assert state()['transactions'][-1]['id'].startswith('salary-')
  assert page.get_by_role('button',name='Учтено',exact=True).is_disabled()
  print('PASS plans edits, plan/fact separation, salary confirmation')
  page.get_by_role('button',name='Цели',exact=True).click()
  page.get_by_role('heading',name='Цели',exact=True).wait_for()
  page.get_by_role('button',name='Удалить',exact=True).click()
  assert not state()['goals']
  assert any(x['type']=='saving' and x['goalId'] is None for x in state()['transactions'])
  print('PASS goal removal preserves savings transaction')
  page.reload()
  page.get_by_role('heading',name='Цели',exact=True).wait_for()
  assert len(state()['transactions'])==2
  page.get_by_role('button',name='Профиль',exact=True).click()
  page.get_by_role('heading',name='Профиль',exact=True).wait_for()
  original=state()
  with page.expect_download() as pending:
    page.get_by_role('button',name='Экспорт JSON').click()
  download=pending.value
  exported=json.loads(open(download.path()).read())
  assert exported==original
  page.get_by_role('button',name='Сбросить приложение').click()
  assert not state()['transactions']
  page.locator('#profile-import-file').set_input_files({'name':'qa.json','mimeType':'application/json','buffer':json.dumps(exported).encode()})
  page.get_by_text('Данные восстановлены',exact=True).wait_for()
  assert state()==original
  print('PASS reload, export, reset, import')
  assert not errs,errs
  print('PASS zero page errors')
  browser.close()
server.shutdown()
