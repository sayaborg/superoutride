-- drive a game: coin, start, accelerate, weave; scan sprite RAM for candidate codes; snapshot on first sight
local function F(spec) if not spec or spec=="" then return nil end local p,n=spec:match("([^|]+)|(.+)"); local port=manager.machine.ioport.ports[p]; if not port then print("noport",p) return nil end local fl=port.fields[n]; if not fl then print("nofield",n) end return fl end
local coin=F(os.getenv("COIN")); local start=F(os.getenv("START")); local accel=F(os.getenv("ACCEL")); local steer=F(os.getenv("STEER"))
local shift=F(os.getenv("SHIFT")); local brake=F(os.getenv("BRAKE"))
local amax=tonumber(os.getenv("AMAX") or "1"); local smin=tonumber(os.getenv("SMIN") or "0"); local smax=tonumber(os.getenv("SMAX") or "255"); local smid=tonumber(os.getenv("SMID") or "128")
local from=tonumber(os.getenv("FROM"),16); local to=tonumber(os.getenv("TO"),16)
local mask=tonumber(os.getenv("MASK"),16); local stride=tonumber(os.getenv("STRIDE")); local offs=tonumber(os.getenv("OFFS") or "-1")
local cands={}; for l in io.lines(os.getenv("CANDS")) do cands[tonumber(l,16)]=true end
local total=tonumber(os.getenv("FRAMES")); local out=io.open(os.getenv("OUT"),"w")
local sp; if os.getenv("SHARE") then sp=manager.machine.memory.shares[os.getenv("SHARE")] else sp=manager.machine.devices[os.getenv("CPU") or ":maincpu"].spaces["program"] end
local f=0; local seen={}; local nsnap=0; local every=tonumber(os.getenv("EVERY") or "0")
local function set(fl,v) if fl then local ok,e=pcall(function() fl:set_value(v) end); if not ok then print(e) end end end
emu.register_frame_done(function()
 local ok,e=pcall(function()
  f=f+1
  local T0=tonumber(os.getenv("T0") or "0"); local g=f; f=f-T0
  if f>=60 and f<66 then set(coin,1) elseif f==66 then set(coin,0) end
  if f>=90 and f<96 then set(coin,1) elseif f==96 then set(coin,0) end
  if (f>=400 and f<406) or (f>=700 and f<706) or (f>=1000 and f<1006) then set(start,1) else set(start,0) end
  if f>=400 then set(accel,amax) end
  if f>1200 then local ph=math.floor(f/240)%4; if ph==1 then set(steer,smax) elseif ph==3 then set(steer,smin) else set(steer,smid) end end
  if brake and f>1200 then if f%600>540 then set(brake,amax) else set(brake,0) end end
  if shift and f==1500 then set(shift,1) end
  local pulse=F(os.getenv("PULSE")); if pulse and f>1600 then if f%300<12 then set(pulse,1) else set(pulse,0) end end
  f=g
  if os.getenv("REGIONS") and string.find(","..os.getenv("DUMP_AT")..",",","..f..",",1,true) then
    for spec in string.gmatch(os.getenv("REGIONS"),"[^;]+") do
      local name,src,base,size=spec:match("([^|]+)|([^|]+)|([^|]+)|([^|]+)")
      base=tonumber(base,16); size=tonumber(size,16)
      local mem; if src:sub(1,1)=="=" then mem=manager.machine.memory.shares[src:sub(2)] else mem=manager.machine.devices[src].spaces["program"] end
      local t={} for a=base,base+size-1,2 do local w=mem:read_u16(a); t[#t+1]=string.char(w>>8,w&255) end
      local o=io.open(string.format("%s/%s-%d.bin",os.getenv("RDIR"),name,f),"wb"); o:write(table.concat(t)); o:close()
    end
    manager.machine.video:snapshot()
  end
  if os.getenv("PAL_AT") and string.find(","..os.getenv("PAL_AT")..",",","..f..",",1,true) then
    local o=io.open(os.getenv("PAL_OUT"),"a")
    for tag,dev in pairs(manager.machine.palettes) do local t={"F"..f.." "..tag} for i=0,dev.entries-1 do t[#t+1]=string.format("%06x",dev:pen_color(i) & 0xffffff) end o:write(table.concat(t," ").."\n") end o:close() end
  if every>0 and f%every==0 then manager.machine.video:snapshot()
    local dd=os.getenv("DUMP_DIR"); if dd then local o=io.open(string.format("%s/%06d.bin",dd,f),"wb"); local sz=tonumber(os.getenv("DUMP_SIZE") or "0",16); local base=tonumber(os.getenv("DUMP_FROM") or "0",16); local t={} for a=base,base+sz-1,2 do local w=sp:read_u16(a); t[#t+1]=string.char(w>>8,w&255) end o:write(table.concat(t)); o:close() end end
  if f%3==0 and f>300 then
   local fresh=false
   for a=from,to-2,2 do local rel=(a-from)%stride
    if offs<0 or rel==offs then local w=sp:read_u16(a); local c=w&mask
     if cands[c] then if not seen[c] then seen[c]=f; fresh=true; out:write(string.format("%x first %d at %x\n",c,f,a)); out:flush() end end end end
   if fresh and nsnap<tonumber(os.getenv("NSNAP") or "40") then manager.machine.video:snapshot(); nsnap=nsnap+1; out:write("snap at "..f.."\n") end
  end
  if f>=total then out:close(); manager.machine:exit() end
 end)
 if not ok then print("ERR",e); manager.machine:exit() end
end)
