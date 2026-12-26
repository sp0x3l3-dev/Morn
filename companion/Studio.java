package app.morn.client;

import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

final class Studio extends Screen {
    private static final String[] TABS={"Skins","Emotes","Coins","Locker"};
    private static final String[] DANCES={"Salute","Side step","Starburst","Robot","Curtain call",
        "Air combo","Glide","Victory",Morn.ITEMS[0],Morn.ITEMS[1]};
    private static final int PINK=0xffff629c, TEXT=0xfff7f6fa, DIM=0xffc3c0d0;
    private final Screen parent;
    private List<Skins.Outfit> saved=List.of();
    private int left,top,tab,page,confirm=-1;
    private boolean waiting;
    Studio(Screen parent) {
        super(Component.literal("Morn"));
        this.parent=parent;
    }
    @Override public void onClose() { minecraft.gui.setScreen(parent); }
    @Override public boolean isPauseScreen() { return false; }
    private Button button(String title,int x,int y,int w,Runnable action) {
        return addRenderableWidget(Button.builder(Component.literal(title),b->action.run())
            .bounds(left+x,top+y,w,18).build());
    }
    private void show(int section) {
        painting=false;
        tab=section;
        confirm=-1;
        Morn.notice="";
        rebuildWidgets();
    }
    @Override public void tick() {
        if (minecraft.player==null || !minecraft.player.isAlive()) { minecraft.gui.setScreen(null); return; }
        if (tab==0 && waiting!=(Skins.busy || !Skins.SAVED.isDone())) rebuildWidgets();
    }
    @Override protected void init() {
        left=(width-304)/2;
        top=(height-224)/2;
        button("Back",245,7,49,this::onClose);
        for(int n=0;n<TABS.length;n++) {
            int index=n;
            button(TABS[n],10+n*72,32,68,()->show(index)).active=tab!=n;
        }
        waiting=Skins.busy || !Skins.SAVED.isDone();
        saved=Skins.SAVED.getNow(List.of());
        if (confirm>=0) {
            button("Cancel",17,146,130,()->show(tab));
            button(tab==0?"Apply skin":"Unlock",157,146,130,()->{
                if (tab==0) Skins.wear(minecraft,saved.get(confirm));
                else if (Morn.wallet.buy(confirm)) {
                    Morn.persist();
                    if (confirm<2) Morn.fillWheel();
                }
                show(tab);
            });
        } else if (tab==0) {
            for (int i=0;i<4 && page*4+i<saved.size();i++) {
                int index=page*4+i;
                var skin=saved.get(index);
                String label=font.plainSubstrByWidth(skin.name(),160)+"  ·  "+skin.variant();
                button(label,34,59+i*24,260,()->{ confirm=index; rebuildWidgets(); }).active=!waiting;
            }
            button("<",10,158,30,()->{ page--; rebuildWidgets(); }).active=page>0;
            button(">",86,158,30,()->{ page++; rebuildWidgets(); }).active=(page+1)*4<saved.size();
            button("Refresh nearby skins",124,158,170,()->Skins.refresh(minecraft,false)).active=!waiting;
        } else if (tab==1) {
            for (int i=0;i<DANCES.length;i++) {
                int n=i;
                boolean locked=n>=8 && !Morn.wallet.owned(n-8);
                button(DANCES[n]+(locked?" · 50":""),
                    10+n%2*144,59+n/2*22,140,()->{
                    if (locked) show(2);
                    else if (Morn.play(n)) minecraft.gui.setScreen(null);
                    else Morn.notice="Emotecraft isn't ready. Try again in a moment.";
                });
            }
            button("Fill empty wheel",10,171,140,()->Morn.notice=Morn.fillWheel()?
                "Morn wheel ready. Press B in game.":"Keep an empty wheel page or play here.");
            button("Sounds: "+(Morn.wallet.mute?"Off":"On"),154,171,140,()->{
                Morn.wallet.mute=!Morn.wallet.mute;
                Morn.persist();
                rebuildWidgets();
            });
        } else if (tab==3) {
            var w=Morn.wallet;
            if (painting) {
                button("Use design",144,133,147,()->{
                    w.pixels=design;
                    w.banner=4;
                    saveLook();
                    painting=false;
                    rebuildWidgets();
                });
                button("Clear",144,155,70,()->design="0".repeat(160));
                button("Cancel",221,155,70,()->{painting=false; rebuildWidgets();});
            } else {
                cycle("Head",new String[]{"Skin","Ice horns","Sun halo","Ruby horns"},w.head,58,i->{
                    w.head=i; w.horns=false;
                });
                cycle("Glasses",new String[]{"Off","Dusk","Blush","Ice"},w.specs,78,i->w.specs=i);
                cycle("Wings",new String[]{"Skin","Dragon","Frost"},w.back,98,i->{
                    w.back=i; w.wings=false;
                });
                cycle("Pet",new String[]{"Off","Tabby","Mini sleigh"},w.pet,118,i->w.pet=i);
                cycle("Cape",new String[]{"Off","Nebula","Horizon","Morn","Custom"},w.banner,138,i->w.banner=i);
                button(new String[]{"Rose","Ice","Sun","Mint","Iris","Pearl"}[w.dye],140,158,71,()->{
                    w.dye=(w.dye+1)%6; saveLook(); rebuildWidgets();
                });
                button("Paint",215,158,79,()->{
                    design=Locker.design(w); painting=true; rebuildWidgets();
                });
                button("Reset outfit",140,178,154,()->{
                    w.head=w.specs=w.back=w.pet=w.banner=0;
                    w.horns=w.wings=false;
                    saveLook(); rebuildWidgets();
                });
            }
        } else {
            var wallet=Morn.wallet;
            for (int n=0;n<4;n++) {
                int index=n;
                boolean owned=wallet.owned(n);
                boolean on=n==2?wallet.horns:wallet.wings;
                String label=!owned?Morn.PRICES[n]+" coins":n<2?"Owned":on?"Unequip":"Equip";
                button(label,192,60+n*25,102,()->{
                    if (!owned) confirm=index;
                    else {
                        if (index==2) { wallet.horns=!wallet.horns; wallet.head=0; }
                        if (index==3) { wallet.wings=!wallet.wings; wallet.back=0; }
                        Morn.persist();
                    }
                    rebuildWidgets();
                }).active=owned?n>=2:wallet.coins>=Morn.PRICES[n];
            }
        }
    }

    private boolean painting;
    private String design="";
    private int ink=3;
    private void saveLook() {
        Morn.notice="";
        Morn.persist();
    }
    private void cycle(String label,String[] values,int n,int y,java.util.function.IntConsumer change){
        button(label+" · "+values[n],140,y,154,()->{
            change.accept((n+1)%values.length);
            saveLook();
            rebuildWidgets();
        });
    }
    private boolean paint(double mx,double my,int key,boolean drag) {
        if(!painting || (key!=0 && key!=1)) return false;
        int x=(int)Math.floor(mx)-left,y=(int)Math.floor(my)-top;
        if(x>=30 && x<110 && y>=63 && y<191) {
            int i=(y-63)/8*10+(x-30)/8;
            design=design.substring(0,i)+Character.forDigit(key==1?0:ink,16)+design.substring(i+1);
            return true;
        }
        if(!drag && x>=146 && x<290 && y>=62 && y<98) {
            ink=(y-62)/18*8+(x-146)/18;
            return true;
        }
        return false;
    }
    @Override public boolean mouseClicked(net.minecraft.client.input.MouseButtonEvent e,boolean twice) {
        return paint(e.x(),e.y(),e.button(),false) || super.mouseClicked(e,twice);
    }
    @Override public boolean mouseDragged(net.minecraft.client.input.MouseButtonEvent e,double dx,double dy) {
        return paint(e.x(),e.y(),e.button(),true) || super.mouseDragged(e,dx,dy);
    }
    private void locker(GuiGraphicsExtractor g,int mx,int my) {
        var w=Morn.wallet;
        g.fillGradient(left+10,top+58,left+134,top+196,0xff151523,0xff48243e);
        String pattern=painting?design:Locker.design(w);
        if(painting) {
            for(int i=0;i<16;i++){
                int x=left+146+(i%8)*18,y=top+62+(i/8)*18;
                g.fill(x+2,y+2,x+16,y+16,0xff000000|Locker.palette(w,i));
                if(i==ink) g.outline(x,y,18,18,TEXT);
            }
            g.text(font,"Drag to paint",left+146,top+103,TEXT,false);
            g.text(font,"Right-click to erase",left+146,top+116,DIM,false);
        } else if(minecraft.player!=null) {
            net.minecraft.client.gui.screens.inventory.InventoryScreen.extractEntityInInventoryFollowsMouse(
                g,left+11,top+59,left+133,top+195,43,.04f,mx,my,minecraft.player);
        }
        if(painting || w.banner!=0) {
            int scale=painting?8:2;
            for(int i=0;i<160;i++) {
                int x=left+(painting?30:111)+(i%10)*scale,y=top+(painting?63:160)+(i/10)*scale;
                int colour=Locker.palette(w,Character.digit(pattern.charAt(i),16));
                g.fill(x,y,x+scale,y+scale,0xff000000|colour);
                if(painting) g.outline(x,y,8,8,0x22101010);
            }
        }
        line(g,Morn.notice.isEmpty()?"Local outfit · Visible to you in this instance":Morn.notice,205,PINK);
    }

    private void line(GuiGraphicsExtractor g,String message,int y,int colour) {
        g.centeredText(font,font.plainSubstrByWidth(message,286),left+152,top+y,colour);
    }
    private void face(GuiGraphicsExtractor g,int slot,int x,int y) {
        var image=saved.get(slot).face();
        for (int offset:new int[]{8,40}) for (int v=0;v<8;v++) for(int u=0;u<8;u++) {
            int argb=image.getRGB(u+offset,v+8);
            if ((argb>>>24)>0) g.fill(x+2*u,y+2*v,x+2*u+2,y+2*v+2,argb);
        }
    }
    @Override public void extractRenderState(GuiGraphicsExtractor g,int mx,int my,float dt) {
        g.fillGradient(left,top,left+304,top+224,0xff27202c,0xff13141d);
        g.outline(left,top,304,224,0xff674256);
        Morn.logo(g,left+11,top+10);
        g.text(font,"Morn",left+30,top+12,TEXT,false);
        g.text(font,Morn.creator?"Owner · All unlocked":Morn.wallet.coins+" Morn Coins",left+104,top+12,0xffffce70,false);
        g.fill(left+10+72*tab,top+50,left+78+72*tab,top+52,PINK);
        if (confirm>=0) {
            line(g,tab==0?saved.get(confirm).name():Morn.ITEMS[confirm],73,PINK);
            if (tab==0) {
                line(g,"Change "+minecraft.getUser().getName()+"'s Java skin?",96,TEXT);
                line(g,"Uploads this skin to Minecraft for all servers.",112,DIM);
                line(g,"Some players may need to rejoin.",126,DIM);
            } else {
                line(g,"Spend "+Morn.PRICES[confirm]+" Morn Coins?",98,TEXT);
                line(g,"This unlock stays in this instance.",119,DIM);
            }
        } else if (tab==0) {
            if (saved.isEmpty()) {
                line(g,waiting?"Loading skins…":"Your wardrobe is empty",91,TEXT);
                line(g,"Save skins in Morn, then relaunch the game.",107,DIM);
            }
            for(int i=0;i<4 && page*4+i<saved.size();i++) face(g,page*4+i,left+11,top+60+24*i);
            g.centeredText(font,(page+1)+"/"+Math.max(1,(saved.size()+3)/4),left+63,top+163,DIM);
            line(g,"Refresh checks you and 3 nearby players.",182,DIM);
            line(g,Skins.status,202,PINK);
        } else if (tab==1) {
            line(g,Morn.notice.isEmpty()?"Move freely. Sneak or attack to stop.":Morn.notice,202,PINK);
        } else if (tab==3) {
            locker(g,mx,my);
        } else {
            for(int i=0;i<4;i++) g.text(font,Morn.ITEMS[i],left+17,top+65+25*i,TEXT,false);
            line(g,"Earn 25 coins every 5 minutes of play.",167,TEXT);
            line(g,"Local unlocks · no cash value",181,DIM);
            line(g,Morn.notice.isEmpty()?"Equipped items here are visible to you.":Morn.notice,202,PINK);
        }
        super.extractRenderState(g,mx,my,dt);
    }
}
