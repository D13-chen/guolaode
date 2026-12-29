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
KEY = (ROOT / '後台連結.txt').read_text(encoding='utf8').strip().split('#')[1]  # 站長的鑰匙，不進 git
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

    def locked():
        for tail in ('', '#' + 'A' * 22):
            c = br.new_context(); p = c.new_page(); socks = []
            p.on('websocket', lambda w: socks.append(w.url)); p.goto(base + 'ai.html' + tail)
            expect(p.locator('#locked')).to_be_visible(); p.keyboard.press('Escape'); p.keyboard.press('Escape'); p.wait_for_timeout(1500)
            expect(p.locator('#locked')).to_be_visible(); expect(p.locator('main')).to_be_hidden()
            assert p.input_value('#link') == '' and not socks and p.locator('#states button').count() == 0, '沒鎖住'
            shot(p, '00-locked'); c.close()
    check('沒有專屬連結（或鑰匙亂猜）進不了後台', locked)

    h.goto(base + 'ai.html#' + KEY)
    expect(h.locator('#link')).not_to_have_value('', timeout=WAIT)
    assert KEY not in h.url, '鑰匙還留在網址列'
    link = h.input_value('#link')
    assert KEY not in link, '邀請連結洩漏了鑰匙'
    check('後台連上線、有連結和 QR', lambda: (expect(h.locator('#status')).to_have_text('上班中', timeout=WAIT), expect(h.locator('#qr svg')).to_be_visible()))
    shot(h, '01-host-start')

    a.goto(link)
    def enter():
        expect(a.locator('#hi')).to_contain_text('這不是 Claude，也和 Anthropic 無關')
        shot(a, '02-player-hi')
        a.fill('#nick', '小明'); a.click('#hi button')
        expect(a.locator('#status')).to_have_text('上班中', timeout=WAIT)
        expect(a.locator('.fine')).to_contain_text('這不是 Claude')
        expect(a.locator('a[href="ai.html"]').first).to_be_hidden()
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

    def chips():
        h.click('#canned button:has-text("隨機一句")'); assert len(h.input_value('#input')) > 3
        h.fill('#input', '')
        h.locator('#canned').hover(); h.mouse.wheel(0, 400); h.wait_for_timeout(200)
        assert h.evaluate("document.querySelector('#canned').scrollLeft") > 100, '滾輪捲不動'
        h.click('#canned button:has-text("答案是 67。")'); assert h.input_value('#input') == '答案是 67。'
        h.fill('#input', '')
    check('罐頭回覆：隨機、滾輪左右捲、點了放進輸入框', chips)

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

    def limit():
        ask(a, '最後一題'); h.click('.conv:has-text("小明")')
        expect(h.locator('.live')).to_contain_text('他現在看到', timeout=WAIT)
        h.click('.lock'); shot(h, '14-host-limit'); h.click('#lim button[value="-1"]')
        expect(a.locator('#limit')).to_be_visible(timeout=WAIT)
        expect(a.locator('#limit')).to_contain_text('使用上限'); expect(a.locator('#input')).to_be_disabled(); expect(a.locator('#send')).to_be_disabled()
        expect(a.locator('.turn').last).to_contain_text('額度用完了'); expect(a.locator('.turn').last.locator('button[aria-label="重新生成"]')).to_be_disabled()
        expect(h.locator('.turn').last).to_contain_text('這題不用答了'); expect(h.locator('.live')).to_contain_text('他被鎖住了')
        shot(a, '15-player-limit'); no_overflow(a)
        a.reload(); expect(a.locator('#input')).to_be_disabled(timeout=WAIT)   # 重新整理也逃不掉
        a.click('#menu'); a.click('#new'); expect(a.locator('#input')).to_be_disabled()  # 開新對話也逃不掉
        for x in a.locator('#ideas button').all(): expect(x).to_be_disabled()
        expect(b.locator('#input')).to_be_enabled(); expect(b.locator('#limit')).to_be_hidden()  # 另一個同學不受影響
        h.click('.lock'); expect(a.locator('#input')).to_be_enabled(timeout=WAIT); expect(a.locator('#limit')).to_be_hidden()
        a.click('#menu'); a.click('#list button')
    check('達到使用上限：打不了字、重新整理和新對話都沒用、不影響別人、可恢復', limit)

    def limit_expire():
        h.click('.lock'); h.click('#lim button[value="1"]')
        expect(a.locator('#limit-when')).to_contain_text('秒恢復', timeout=WAIT); expect(a.locator('#input')).to_be_disabled()
        expect(a.locator('#input')).to_be_enabled(timeout=70_000); expect(h.locator('.lock')).to_have_text('達到使用上限', timeout=5000)
        ask(a, '我回來了'); expect(h.locator('.ask').last).to_contain_text('我回來了', timeout=WAIT)
        answer(h, '歡迎回來'); expect(a.locator('.turn').last).to_contain_text('歡迎回來', timeout=WAIT)
    check('鎖 1 分鐘，時間到自動恢復、能繼續問', limit_expire)

    def small_host():
        h.set_viewport_size({'width': 390, 'height': 664}); no_overflow(h)  # iPhone Safari 扣掉網址列的高度
        ask(a, '再畫一張', draw=True); expect(h.locator('.pad-canvas')).to_be_visible(timeout=WAIT)
        expect(h.locator('.topic')).to_have_text('題目：再畫一張')
        for sel in ('.topic', '.pad-canvas', '#send'):
            r = h.locator(sel).bounding_box(); assert r['y'] >= 0 and r['y'] + r['height'] <= 664, f'{sel} 超出畫面 {r}'
        no_overflow(h); shot(h, '13-host-phone')
    check('用手機當 AI：畫布和送出鍵都在畫面內', small_host)

    def lost():
        p = br.new_context().new_page(); p.goto(base); expect(p.locator('#lost')).to_be_visible(); p.keyboard.press('Escape'); p.keyboard.press('Escape'); expect(p.locator('#lost')).to_be_visible(); expect(p.locator('main')).to_be_hidden(); assert not any(x.is_visible() for x in p.locator('a[href="ai.html"]').all()); p.close()
    check('沒有邀請連結進不去', lost)

    check('沒有程式錯誤', lambda: (_ for _ in ()).throw(AssertionError(errors)) if errors else None)
    br.close()

print(f'\n{sum(results)}/{len(results)} 通過')
sys.exit(0 if all(results) else 1)
