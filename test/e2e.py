"""端對端測試：三個獨立瀏覽器，走真的轉送站。
用法：python -X utf8 test/e2e.py [網址] [--shots 資料夾]
不給網址就自己開本機伺服器。
"""
import functools, http.server, pathlib, re, sys, threading, time, traceback
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parent.parent
args = sys.argv[1:]
shots = pathlib.Path(args[args.index('--shots') + 1]) if '--shots' in args else None
base = next((a for a in args if a.startswith('http')), None)
if not base:
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://localhost:{srv.server_port}/'
base = base.rstrip('/') + '/'
WAIT = 20_000
results, errors = [], []


def check(name, fn):
    t = time.time()
    try:
        fn(); ok = True; why = ''
    except Exception as e:
        ok = False; why = str(e).split('\n')[0][:200]; traceback.print_exc(limit=2)
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name}  ({time.time() - t:.1f}s) {why}", flush=True)


def shot(page, name):
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(shots / f'{name}.png'))


def watch(page, who):
    # 不算錯：轉送站斷線（會自動重連）、Google 字型碎片斷線（改用系統字體）
    page.on('pageerror', lambda e: errors.append(f'{who}: {e}'))
    page.on('console', lambda m: errors.append(f"{who}: {m.text} {m.location.get('url', '')}") if m.type == 'error' and 'WebSocket' not in m.text and 'fonts.gstatic.com' not in m.location.get('url', '') else None)
    return page


def ask(p, text, draw=False):
    if draw: p.click('#draw')
    p.fill('#input', text)
    p.click('#send')


def answer(h, text):
    h.fill('#input', text)
    h.click('#send')


def no_overflow(p):
    w = p.evaluate('[document.documentElement.scrollWidth, innerWidth]')
    assert w[0] <= w[1], f'橫向超出 {w}'


with sync_playwright() as pw:
    br = pw.chromium.launch(channel='chrome', headless=True)
    hc = br.new_context(viewport={'width': 1280, 'height': 820}, locale='zh-TW')
    ac = br.new_context(viewport={'width': 390, 'height': 800}, locale='zh-TW', has_touch=True, is_mobile=True)
    bc = br.new_context(viewport={'width': 1200, 'height': 800}, locale='zh-TW', color_scheme='dark')
    h, a, b = watch(hc.new_page(), '後台'), watch(ac.new_page(), 'A'), watch(bc.new_page(), 'B')

    h.goto(base + 'ai.html')
    link = h.input_value('#link')
    check('後台連上線、有連結和 QR', lambda: (expect(h.locator('#status')).to_have_text('上班中', timeout=WAIT), expect(h.locator('#qr svg')).to_be_visible()))
    shot(h, '01-host-start')

    a.goto(link)
    def enter():
        expect(a.locator('#hi')).to_contain_text('這不是 Claude，也和 Anthropic 無關')
        shot(a, '02-player-hi')
        a.fill('#nick', '小明'); a.click('#hi button')
        expect(a.locator('#status')).to_have_text('上班中', timeout=WAIT)
        expect(a.locator('.fine')).to_contain_text('這不是 Claude')
        no_overflow(a); shot(a, '03-player-empty')
    check('同學 A 進場、看到「不是 Claude」、看到你在線上', enter)

    def ime():
        a.fill('#input', 'ㄋㄧˇ')
        a.evaluate("document.querySelector('#input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}))")
        assert a.locator('.turn').count() == 0
        a.fill('#input', '')
    check('注音選字按 Enter 不會誤送', ime)

    def first():
        ask(a, '為什麼天空是藍的')
        expect(h.locator('.conv b')).to_have_text('小明', timeout=WAIT)
        expect(h.locator('.ask')).to_contain_text('為什麼天空是藍的')
        h.click('#states button:has-text("翻課本中")')
        expect(a.locator('.think .now')).to_have_text('翻課本中', timeout=WAIT)
        shot(a, '04-player-thinking'); shot(h, '05-host-answering')
    check('提問 → 後台收到 → 思考狀態傳回去', first)

    def reply1():
        answer(h, '因為**藍光**比較愛亂跑。\n\n- 紅光：直直走\n- 藍光：到處撞\n\n課本是這樣寫的 <img src=x onerror=alert(1)>')
        expect(a.locator('.answer li')).to_have_count(2, timeout=WAIT)
        expect(a.locator('.answer strong')).to_have_text('藍光')
        expect(a.locator('.answer')).to_contain_text('<img src=x', timeout=WAIT)
        assert a.locator('.answer img').count() == 0
        expect(a.locator('button.think')).to_contain_text('思考了')
        a.click('button.think'); expect(a.locator('.log li')).to_have_text('翻課本中')
        expect(h.locator('.meta')).to_contain_text('已送達', timeout=WAIT)
        shot(a, '06-player-answer')
    check('文字回答、粗體清單、思考過程可展開、HTML 不會被執行', reply1)

    def rate():
        a.click('button[aria-label="答得好"]')
        expect(h.locator('.meta')).to_contain_text('他按了讚', timeout=WAIT)
    check('按讚傳到後台', rate)

    def regen():
        a.click('button[aria-label="重新生成"]')
        expect(h.locator('.turn .note')).to_contain_text('再答一次', timeout=WAIT)
        answer(h, '好啦，因為它開心。')
        expect(a.locator('.pager')).to_contain_text('2/2', timeout=WAIT)
        a.click('button[aria-label="上一個版本"]')
        expect(a.locator('.answer')).to_contain_text('亂跑'); expect(a.locator('.pager')).to_contain_text('1/2')
    check('重新生成，兩個版本可以切換', regen)

    def draw():
        ask(a, '畫一隻加班的貓', draw=True)
        expect(h.locator('.tag')).to_contain_text('他要你畫圖', timeout=WAIT)
        expect(h.locator('.pad-canvas')).to_be_visible(); expect(a.locator('.canvas-wait')).to_be_visible(timeout=WAIT)
        shot(a, '07-player-drawing')
        c = h.locator('.pad-canvas').bounding_box()
        P = lambda x, y: (c['x'] + x * c['width'], c['y'] + y * c['height'])
        def stroke(pts):
            h.mouse.move(*P(*pts[0])); h.mouse.down()
            for p in pts[1:]: h.mouse.move(*P(*p), steps=6)
            h.mouse.up()
        stroke([(.25, .75), (.2, .45), (.24, .2), (.38, .33), (.62, .33), (.76, .2), (.8, .45), (.75, .75), (.25, .75), (.24, .7)])
        stroke([(.36, .5), (.46, .5)]); stroke([(.54, .5), (.64, .5)]); stroke([(.46, .63), (.5, .66), (.54, .63)])
        h.click('.pad button[title="橘"]'); h.click('.pad button[title="油漆桶"]')
        h.mouse.click(*P(.5, .43))
        shot(h, '08-host-pad')
        px = h.evaluate("(()=>{const g=document.querySelector('.pad-canvas').getContext('2d');return [[...g.getImageData(400,340,1,1).data],[...g.getImageData(20,20,1,1).data]]})()")
        assert px[0][:3] == [240, 138, 36] and px[1][:3] == [255, 255, 255], f'油漆桶結果不對 {px}'
        answer(h, '加班到半夜的貓')
        expect(a.locator('.pic img')).to_be_visible(timeout=WAIT)
        w = a.evaluate("(async()=>{const i=document.querySelector('.pic img');await i.decode();return [i.naturalWidth,i.src.length]})()")
        assert w[0] == 800, w
        print(f'      圖片大小 {w[1] / 1024:.0f} KB')
        time.sleep(3.5); no_overflow(a); shot(a, '09-player-picture')
    check('畫圖模式：筆、油漆桶、圖片送達', draw)

    def stop():
        ask(a, '算了當我沒問')
        expect(h.locator('.live')).to_contain_text('他現在看到', timeout=WAIT)
        a.click('#send'); expect(a.locator('.turn').last).to_contain_text('你按了停止')
        expect(h.locator('.turn').last).to_contain_text('按了停止', timeout=WAIT)
        a.locator('.turn').last.locator('button[aria-label="重新生成"]').click()
        expect(h.locator('.live')).to_contain_text('他現在看到', timeout=WAIT)
        answer(h, '你明明就有問'); expect(a.locator('.turn').last).to_contain_text('你明明就有問', timeout=WAIT)
    check('停止，再重新生成也收得到', stop)

    def two():
        b.goto(link); b.fill('#nick', '阿華'); b.click('#hi button')
        shot(b, '10-player-dark')
        png = b.screenshot()  # 拿一張真的 PNG 當照片
        b.set_input_files('#file', {'name': 'x.png', 'mimeType': 'image/png', 'buffer': png})
        expect(b.locator('#thumb')).to_be_visible()
        ask(b, '這題怎麼寫')
        expect(h.locator('.conv')).to_have_count(2, timeout=WAIT)
        h.click('.conv:has-text("阿華")'); expect(h.locator('.ask img')).to_be_visible()
        n = a.locator('.turn').count()
        h.click('#retitle'); h.fill('#ti-in', '不會寫功課的人'); h.click('#ti button')
        answer(h, '用筆寫')
        expect(b.locator('.answer')).to_have_text('用筆寫', timeout=WAIT)
        expect(b.locator('#title')).to_have_text('不會寫功課的人', timeout=WAIT)
        assert a.locator('.turn').count() == n and '用筆寫' not in a.locator('#lane').inner_text()
        shot(b, '11-player-dark-answer')
    check('第二個同學：附照片、改標題、兩邊對話不會混在一起', two)

    def away():
        global a
        ask(a, '我等等回來'); h.click('.conv:has-text("小明")')
        expect(h.locator('.live')).to_contain_text('他現在看到', timeout=WAIT)
        a.close(); time.sleep(1); answer(h, '你不在我也答完了'); time.sleep(3)
        a = watch(ac.new_page(), 'A'); a.goto(link)
        expect(a.locator('.turn').last).to_contain_text('你不在我也答完了', timeout=40_000)
    check('同學關掉網頁再回來，錯過的回答會補到', away)

    def host_away():
        global h
        h.close()
        expect(a.locator('#status')).to_have_text('不在位子上', timeout=100_000)
        ask(a, '有人在嗎'); expect(a.locator('.think .now')).to_contain_text('不在位子上')
        shot(a, '12-player-host-away')
        h = watch(hc.new_page(), '後台'); h.goto(base + 'ai.html')
        expect(h.locator('.ask').last).to_contain_text('有人在嗎', timeout=40_000)
        assert h.locator('.conv').count() == 2, '舊對話不見了'
        answer(h, '在，剛去上廁所'); expect(a.locator('.turn').last).to_contain_text('剛去上廁所', timeout=WAIT)
    check('你關掉後台再打開，期間的問題會補到、舊對話還在', host_away)

    def rename():
        h.click('#settings'); h.fill('#ai-ver', 'Oops 6.8'); h.click('#set button[type=submit]')
        expect(a.locator('#model')).to_have_text('Oops 6.8', timeout=WAIT)
    check('改版本名稱，同學那邊馬上變', rename)

    def small_host():
        h.set_viewport_size({'width': 390, 'height': 664}); no_overflow(h)  # iPhone Safari 扣掉網址列的高度
        ask(a, '再畫一張', draw=True); expect(h.locator('.pad-canvas')).to_be_visible(timeout=WAIT)
        expect(h.locator('.topic')).to_have_text('題目：再畫一張')
        for sel in ('.topic', '.pad-canvas', '#send'):
            r = h.locator(sel).bounding_box(); assert r['y'] >= 0 and r['y'] + r['height'] <= 664, f'{sel} 超出畫面 {r}'
        no_overflow(h); shot(h, '13-host-phone')
    check('用手機當 AI：畫布和送出鍵都在畫面內', small_host)

    def lost():
        p = br.new_context().new_page(); p.goto(base); expect(p.locator('#lost')).to_be_visible(); p.close()
    check('沒有邀請連結進不去', lost)

    check('沒有程式錯誤', lambda: (_ for _ in ()).throw(AssertionError(errors)) if errors else None)
    br.close()

print(f'\n{sum(results)}/{len(results)} 通過')
sys.exit(0 if all(results) else 1)
