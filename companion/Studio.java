package app.morn.client;

import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

final class Studio extends Screen {
    private static final String[] TABS={"Skins","Emotes","Coins"};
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
        for(int n=0;n<3;n++) {
            int index=n;
            button(TABS[n],10+n*96,32,92,()->show(index)).active=tab!=n;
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
                        if (index==2) wallet.horns=!wallet.horns;
                        if (index==3) wallet.wings=!wallet.wings;
                        Morn.persist();
                    }
                    rebuildWidgets();
                }).active=owned?n>=2:wallet.coins>=Morn.PRICES[n];
            }
        }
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
        g.text(font,Morn.wallet.coins+" Morn Coins",left+104,top+12,0xffffce70,false);
        g.fill(left+10+96*tab,top+50,left+102+96*tab,top+52,PINK);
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
        } else {
            for(int i=0;i<4;i++) g.text(font,Morn.ITEMS[i],left+17,top+65+25*i,TEXT,false);
            line(g,"Earn 25 coins every 5 minutes of play.",167,TEXT);
            line(g,"Local unlocks · no cash value",181,DIM);
            line(g,Morn.notice.isEmpty()?"Equipped items here are visible to you.":Morn.notice,202,PINK);
        }
        super.extractRenderState(g,mx,my,dt);
    }
}
