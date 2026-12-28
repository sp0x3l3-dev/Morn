package app.morn.client;

import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

final class Studio extends Screen {
    private static final int PINK=0xffff629c, TEXT=0xfff7f6fa, DIM=0xffc3c0d0;
    private final Screen parent;
    private List<Skins.Outfit> saved=List.of();
    private int left,top,page,confirm=-1;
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
    private void show() {
        confirm=-1;
        Morn.notice="";
        rebuildWidgets();
    }
    @Override public void tick() {
        if (minecraft.player==null || !minecraft.player.isAlive()) { minecraft.gui.setScreen(null); return; }
        if (waiting!=(Skins.busy || !Skins.SAVED.isDone())) rebuildWidgets();
    }
    @Override protected void init() {
        left=(width-304)/2;
        top=(height-224)/2;
        button("Back",245,7,49,this::onClose);
        waiting=Skins.busy || !Skins.SAVED.isDone();
        saved=Skins.SAVED.getNow(List.of());
        if (confirm>=0) {
            button("Cancel",17,146,130,()->show());
            button("Apply skin",157,146,130,()->{
                Skins.wear(minecraft,saved.get(confirm));
                show();
            });
        } else {
            for (int i=0;i<4 && page*4+i<saved.size();i++) {
                int index=page*4+i;
                var skin=saved.get(index);
                String label=font.plainSubstrByWidth(skin.name(),160)+"  ·  "+skin.variant();
                button(label,34,59+i*24,260,()->{ confirm=index; rebuildWidgets(); }).active=!waiting;
            }
            button("<",10,158,30,()->{ page--; rebuildWidgets(); }).active=page>0;
            button(">",86,158,30,()->{ page++; rebuildWidgets(); }).active=(page+1)*4<saved.size();
            button("Refresh nearby skins",124,158,170,()->Skins.refresh(minecraft,false)).active=!waiting;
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
        Style.round(g,left,top,304,224,7,0xf7151721);

        Morn.logo(g,left+11,top+10);
        g.text(font,"Skins",left+30,top+12,TEXT,false);
        g.text(font,Morn.creator?"Owner · All unlocked":Morn.wallet.coins+" Morn Coins",left+104,top+12,0xffffce70,false);

        if (confirm>=0) {
            line(g,saved.get(confirm).name(),73,PINK);
                line(g,"Change "+minecraft.getUser().getName()+"'s Java skin?",96,TEXT);
                line(g,"Uploads this skin to Minecraft for all servers.",112,DIM);
                line(g,"Some players may need to rejoin.",126,DIM);
        } else {
            if (saved.isEmpty()) {
                line(g,waiting?"Loading skins…":"Your wardrobe is empty",91,TEXT);
                line(g,Badges.launched?"Save skins in Morn, then relaunch the game.":"Skin transfer needs the integrated companion.",107,DIM);
            }
            for(int i=0;i<4 && page*4+i<saved.size();i++) face(g,page*4+i,left+11,top+60+24*i);
            g.centeredText(font,(page+1)+"/"+Math.max(1,(saved.size()+3)/4),left+63,top+163,DIM);
            line(g,"Refresh checks you and 3 nearby players.",182,DIM);
            line(g,Skins.status,202,PINK);
        }
        super.extractRenderState(g,mx,my,dt);
    }
}
