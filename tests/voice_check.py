"""Three real browsers, real WebRTC: distance curve, mute, block, private calls, consent. Start the server, run "playwright install chromium", then: python tests/voice_check.py"""
import os,time
from playwright.sync_api import sync_playwright
A=["--no-sandbox","--enable-unsafe-swiftshader","--use-angle=swiftshader","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]
U=os.getenv("BUILDPARK_URL","http://localhost:8000/")
ok=lambda n,c,x="":(print(("PASS " if c else "FAIL ")+n,x),fails.append(n) if not c else 0)
fails=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("BROWSER"),args=A)
    P=[]
    for i in range(3):
        p=b.new_context(viewport={"width":520,"height":380},reduced_motion="reduce").new_page()
        p.on("pageerror",lambda e,i=i:(print("ERR",i,e.stack[:500]),fails.append("pageerror")))
        p.on("dialog",lambda d:d.accept())
        p.goto(U); p.wait_for_function("window.buildpark && buildpark.people && document.querySelector('nav')"); P.append(p)
    a,c,x=P
    ids=[p.evaluate("buildpark.id") for p in P]
    at=lambda p,z,x_,y:p.evaluate(f"buildpark.at({z},{x_},{y})")
    lv=lambda p,i:p.evaluate("buildpark.levels()").get(ids[i],{})
    def until(f,s=12):
        t=time.time()
        while time.time()-t<s:
            r=f()
            if r: return r
            a.wait_for_timeout(150)
        return f()
    at(a,1,0,8); at(c,1,2,8); at(x,1,0,-40); a.wait_for_timeout(1200)
    ok("mic is off until asked",all(not p.evaluate("buildpark.voice.on") for p in P) and not lv(a,1))
    a.evaluate("buildpark.go('voiceOn')"); a.wait_for_timeout(2500)
    ok("no link while only one side agreed",not lv(a,1) and not lv(c,0))
    t=time.time(); c.evaluate("buildpark.go('voiceOn')")
    ok("two nearby people connect",until(lambda:lv(a,1).get("state")=="connected" and lv(c,0).get("state")=="connected"),f"{time.time()-t:.1f}s")
    ok("real sound arrives",until(lambda:lv(a,1).get("raw",0)>.003),lv(a,1))
    for m,want in [(1,1),(3,1),(5,.8),(8,.5),(12,.2)]:
        at(c,1,m,8); ok(f"{m} m -> {int(want*100)}%",until(lambda:abs(lv(a,1).get("near",9)-want)<.04,5),round(lv(a,1).get("near",-1),2))
    at(c,1,16,8); ok("16 m -> silent, and sending stops",until(lambda:lv(a,1).get("near",9)<.01 and lv(a,1).get("sending") is False and lv(c,0).get("sending") is False,5),lv(a,1))
    at(c,1,40,8); ok("link closed when far",until(lambda:not lv(a,1),6))
    at(c,1,2,8); ok("reconnects on return",until(lambda:lv(a,1).get("state")=="connected" and lv(a,1).get("raw",0)>.003))
    c.evaluate("buildpark.go('voiceKey')"); ok("mute stops sending",until(lambda:lv(c,0).get("sending") is False,3)); a.wait_for_timeout(900)
    ok("muted person is silent",until(lambda:lv(a,1).get("raw",1)<.001,3),lv(a,1).get("raw")); c.evaluate("buildpark.go('voiceKey')")
    c.evaluate("buildpark.at(2,0,5)"); ok("walls: another venue hears nothing",until(lambda:not lv(a,1),5)); at(c,1,2,8)
    x.evaluate("buildpark.go('voiceOn')"); at(x,1,-2,8)
    ok("three people all connect",until(lambda:all(len(p.evaluate("Object.values(buildpark.levels()).filter(l=>l.state==='connected')"))==2 for p in P)))
    # private call between a and c while x stands next to them
    a.evaluate(f"buildpark.go('voice-{ids[1]}')"); ok("call rings",until(lambda:c.evaluate("buildpark.voice.call?.state")=="ringing"))
    ok("nothing private before accept",a.evaluate("buildpark.voice.call.state")=="calling")
    c.evaluate("buildpark.go('pickup')"); ok("call connects",until(lambda:lv(a,1).get("call",0)>.9 and lv(a,1).get("raw",0)>.003),lv(a,1))
    ok("bystander hears nothing",until(lambda:lv(a,2).get("sending") is not True and lv(c,2).get("sending") is not True and lv(x,0).get("raw",0)<.001,5),lv(x,0))
    at(c,3,0,5); a.wait_for_timeout(1500); ok("call survives distance",lv(a,1).get("call",0)>.9,lv(a,1))
    a.evaluate("buildpark.go('hangup')"); ok("hang up ends for both",until(lambda:c.evaluate("buildpark.voice.call")is None and a.evaluate("buildpark.voice.call") is None)); at(c,1,2,8)
    ok("nearby voice returns",until(lambda:lv(a,1).get("near",0)>.9 and lv(a,2).get("raw",0)>.003))
    a.evaluate(f"buildpark.go('hush-{ids[2]}')"); ok("mute for me",until(lambda:lv(a,2).get("near",1)<.01 and lv(a,2).get("sending") is False,4))
    a.evaluate(f"buildpark.go('block-{ids[1]}')"); ok("block removes both ways",until(lambda:not lv(a,1) and not lv(c,0) and ids[1] not in [q['id'] for q in a.evaluate("buildpark.people()")] and ids[0] not in [q['id'] for q in c.evaluate("buildpark.people()")],6))
    c.evaluate(f"buildpark.go('voice-{ids[0]}')"); a.wait_for_timeout(700); ok("blocked person cannot call",a.evaluate("buildpark.voice.call") is None)
    x.evaluate("buildpark.go('voiceOff')"); ok("voice off closes mic and links",until(lambda:not lv(c,2) and not x.evaluate("Object.keys(buildpark.levels()).length"),5))
    b.close()
print("FAILS",fails)
raise SystemExit(bool(fails))
