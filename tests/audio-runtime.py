"""Run real Tone.Offline from a local Vite test page; no publication required.
Start npm run dev -- --port 5173 in the same project before this command.
"""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    page=browser.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:5173/tests/audio-runtime.html")
    page.wait_for_function("typeof window.runAudioCheck === 'function'")
    result=page.evaluate("window.runAudioCheck()")
    print(result,errors)
    assert not errors
    assert 0.001<result["peak"]<1 and result["rms"]>.0002
    assert result["invalid"]==result["clips"]==0 and result["stereoDifference"]>0.00001
    assert result["traceEvents"]>=6 and result["variationEvents"]==1
    browser.close()
