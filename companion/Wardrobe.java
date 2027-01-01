package app.morn.client;

import java.util.*;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.joml.Quaternionf;
import org.joml.Vector3f;
import net.minecraft.client.input.*;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import static app.morn.client.Catalog.*;
import static java.lang.Math.*;
import static com.mojang.blaze3d.platform.InputConstants.*;

public final class Wardrobe extends Screen {
    private static final String[] TABS={"All items","Cloaks","Pets","Creators","Outfits"};
    private static final int CREATORS=3;
    private static final int FG=0xfffafbff,LOW=0xffbac0d1,ACTIVE=0xffff75a7,BG=0xff191b24;
    record Target(int x,int y,int w,int h,Runnable fn){
        boolean inside(double a,double b){return a>=x&&a<x+w&&b>=y&&b<y+h;}
    }
    private final List<Target> hits=new ArrayList<>();
    private final Screen parent;
    private EditBox filter;
    private String query="";
    private GuiGraphicsExtractor g;
    private boolean sort,reverse;
    private int page,tab,mx,my;
    private final Map<Integer,Style.Ease> fades=new HashMap<>();
    private final Style.Ease rotation=new Style.Ease();
    Wardrobe(Screen parent){
        super(Component.literal("Morn Locker"));
        this.parent=parent;
    }
    @Override public boolean isPauseScreen(){return false;}
    @Override public void onClose(){minecraft.gui.setScreen(parent);}
    @Override public void removed(){selection=-1;super.removed();}
    @Override public void tick(){if(minecraft.player==null||!minecraft.player.isAlive())minecraft.gui.setScreen(null);}
    private void open(int n){
        tab=n;page=0;query="";selection=-1;
        reverse=false;Morn.notice="";rebuildWidgets();
    }
    private int panel(){return min(width-8,550);}
    private int sidebar(){return max(68,panel()/5);}
    private int top(){return max(4,(height-350)/2);}
    private int stage(){return panel()*28/100;}
    @Override protected void init(){
        hits.clear();fades.clear();
        filter=addRenderableWidget(new EditBox(font,(width-panel())/2+sidebar()+4,top()+5,
            panel()-sidebar()-stage()-42,16,Component.literal("Search locker")));
        filter.setHint(Component.literal("Search…"));
        filter.setValue(query);
        filter.setResponder(s->{query=s;page=0;});
    }
    private String label(int i){return ITEMS[i].name();}
    private List<Integer> items(){
        List<Integer> out=new ArrayList<>();
        if(Morn.creator&&(tab==0||tab==1))out.add(BANNER);
        for(int i=0;i<ITEMS.length;i++){
            if(i==BANNER||!owned(i))continue;
            if(ITEMS[i].creatorCape()||isCat(ITEMS[i])){
                if(tab==CREATORS)out.add(i);
            }else if(tab==0||ITEMS[i].group().equals(TABS[tab]))out.add(i);
        }
        String text=query.toLowerCase(Locale.ROOT);
        if(!text.isEmpty())out.removeIf(i->!label(i).toLowerCase(Locale.ROOT).contains(text));
        if(sort)out.sort(Comparator.comparing(this::label));
        return out;
    }
    private void advance(int delta){
        page=floorMod(page+delta,max(1,(items().size()+8)/9));
    }
    private void commit(){
        if(selection>=0){
            int chosen=selection;
            boolean removing=fit.dressed().has(chosen);
            if(Catalog.commit(fit.toggle(chosen)))selection=removing?-1:chosen;
        }
    }
    static boolean click(MouseButtonEvent event,List<Target> actions,Runnable blur){
        if(event.button()!=MOUSE_BUTTON_LEFT)return false;
        for(Target target:actions)if(target.inside(event.x(),event.y())){
            blur.run();
            target.fn.run();
            return true;
        }
        return false;
    }
    @Override public boolean mouseClicked(MouseButtonEvent e,boolean twice){
        return click(e,hits,this::clearFocus)||super.mouseClicked(e,twice);
    }
    @Override public boolean mouseScrolled(double x,double y,double dx,double dy){
        if(dy!=0)advance(dy>0?-1:1);return true;
    }
    private void tile(Target t,boolean chosen,int key){
        float progress=fades.computeIfAbsent(key,i->new Style.Ease()).hover(t.inside(mx,my));
        int base=chosen?0xff512338:0xff222531;
        Style.round(g,t.x,t.y,t.w,t.h,4,Style.mix(base,chosen?0xff74304c:0xff393e50,progress));
        if(chosen) Style.round(g,t.x+1,t.y+3,2,t.h-6,1,ACTIVE);
    }
    private void title(String text,int x,int y,int w,int color){
        g.centeredText(font,font.plainSubstrByWidth(text,max(1,w-2)),x+w/2,y,color);
    }
    private void btn(String text,int x,int y,int w,int h,boolean chosen,Runnable action){
        var hit=new Target(x,y,w,h,action);hits.add(hit);
        tile(hit,chosen,x*65536+y);
        title(text,x,y+h/2-4,w,chosen?ACTIVE:FG);
    }
    private void thumb(Identifier id,int x,int y,int w,int h,int tw,int th,int frames){
        int row=(int)((System.nanoTime()/100000000L)%frames);
        g.blit(RenderPipelines.GUI_TEXTURED,id,x,y,0f,row*(float)th,w,h,tw,th,tw,th*frames);
    }
    private void box(int x,int y,int w,int h,int color){g.fill(x-w/2,y-h/2,x-w/2+w,y-h/2+h,color);}
    private void item(int i,int x,int y,int size){
        var it=ITEMS[i];
        if(headPet(it)){thumb(petThumb(it),x-size/2,y-size/2,size,size,128,128,1);return;}
        if(shop(it)){
            float u=size/42f;
            for(int layer=0;layer<2;layer++)for(float[] a:it.boxes()){
                int ch=(int)a[7],bone=OutfitRenderer.bone(ch);
                if((ch==16||ch==17||ch==18?0:1)!=layer)continue;
                float ox=switch(bone){case 2->-5;case 3->5;case 4->-1.9f;case 5->1.9f;default->0;};
                float oy=bone>=4?-12:bone>=2?-2:0;
                box(x+round((ox+a[0])*u),y-round((oy+a[1]+4)*u),max(1,round(a[3]*u)),
                    max(1,round(a[4]*u)),0xff000000|(int)a[6]);
            }
            return;
        }
        var imported=LicensedModels.thumb(i);
        if(imported!=null){thumb(imported,x-size/2,y-size/2,size,size,128,128,1);return;}
        float u=size/(it.slot().equals("wings")?36f:it.group().equals("Headwear")?12f:18f);
        float ax=0,ay=0;
        for(float[] a:it.boxes()){ax+=a[0];ay+=a[1];}
        ax/=it.boxes().length;ay/=it.boxes().length;
        for(float[] a:it.boxes()){
            int px=x+round((a[0]-ax)*u),py=y-round((a[1]-ay)*u);
            int w=max(1,round(a[3]*u)),h=max(1,round(a[4]*u)),id=(int)a[8];
            var kind=CosmeticGeometry.kind(it,a);
            int rgb=(int)a[6];
            if(id>=0)box(px,py,w,h,0xff000000|rgb);
            else for(int row=0;row<h;row++){
                double v=2*(row+.5)/h-1,span=switch(kind){
                    case GEM -> 1-abs(v);
                    case ORGANIC -> sqrt(max(0,1-v*v));
                    case FEATHER -> sqrt(max(0,1-v*v))*(.83-.17*v);
                    case RING -> sqrt(max(0,1-v*v));
                    default -> pow(max(0,1-pow(abs(v),5)),.20);
                };
                int half=max(0,round((float)(w*span*.5)));
                int tone=Attachments.shade(rgb,(float)(.14-.28*row/max(1,h)));
                if(kind==CosmeticGeometry.Kind.RING&&abs(v)<.53&&half>1){
                    int hole=max(1,round((float)(w*.25*sqrt(1-v*v))));
                    g.fill(px-half,py-h/2+row,px-hole,py-h/2+row+1,tone);
                    g.fill(px+hole,py-h/2+row,px+half+1,py-h/2+row+1,tone);
                }else g.fill(px-half,py-h/2+row,px+half+1,py-h/2+row+1,tone);
            }
            if(id>=0)thumb(PRINTS[id],px-w/2,py-h/2,w,h,80,128,id<5?1:16);
            if(it.moonGlow())g.blit(RenderPipelines.GUI_TEXTURED,VIDAV_MOON,px-w/2,py-h/2,
                0f,0f,w,h,80,128,80,128,(moonAlpha()<<24)|0xffffff);
        }
    }
    private void settings(){
        minecraft.gui.setScreen(new Preferences(this));
    }
    static final class Preferences extends Screen {
        private final Screen owner;
        private boolean profile;
        Preferences(Screen owner){super(Component.literal("Morn Settings"));this.owner=owner;}
        @Override public boolean isPauseScreen(){return false;}
        @Override public void onClose(){minecraft.gui.setScreen(owner);}
        private void button(String label,int x,int y,int w,Runnable task){
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                Component.literal(label),b->task.run()).bounds(width/2+x,height/2+y,w,20).build());
        }
        private void option(String label,int y,Runnable task){
            button(label,-128,y,256,()->{
                var w=Morn.wallet;
                int before=w.colours;
                task.run();
                Style.configure(w);
                if(w.colours!=before && minecraft.level!=null){
                    minecraft.level.clearTintCaches();
                    minecraft.levelExtractor.allChanged();
                }
                Morn.persist();
                Badges.tick(minecraft);
                rebuildWidgets();
            });
        }
        @Override protected void init(){
            var w=Morn.wallet;
            button("Appearance",-128,-79,125,()->{profile=false;rebuildWidgets();});
            button("Profile",3,-79,125,()->{profile=true;rebuildWidgets();});
            if(profile){
                option("Inventory button: "+(w.hideInventory?"Off":"On"),-51,()->w.hideInventory=!w.hideInventory);
                option("Share Morn badges: "+(w.hideBadge?"Off":"On"),-28,()->w.hideBadge=!w.hideBadge);
                option("Show my cosmetics: "+(w.hideCosmetics?"Off":"On"),-5,()->w.hideCosmetics=!w.hideCosmetics);
                option("Share equipped items: "+(w.hideOutfit?"Off":"On"),18,()->w.hideOutfit=!w.hideOutfit);
                button("Open locker",-128,41,256,()->minecraft.gui.setScreen(owner==null?new Wardrobe(this):owner));
            }else{
                option("World colours: "+new String[]{"Vanilla","Fresh","Vivid"}[w.colours],-51,()->w.colours=(w.colours+1)%3);
                option("Locker accent: "+new String[]{"Rose","Honey","Mint","Iris"}[w.accent],-28,()->w.accent=(w.accent+1)%Style.ACCENTS.length);
                option("Locker motion: "+(w.instantMotion?"Instant":"Smooth"),-5,()->w.instantMotion=!w.instantMotion);
                option("Reset appearance",18,()->{w.colours=1;w.accent=0;w.instantMotion=false;});
            }
            button("Done",-128,77,256,this::onClose);
        }
        @Override public void extractRenderState(GuiGraphicsExtractor gui,int mx,int my,float dt){
            int x=width/2,y=height/2;
            Style.round(gui,x-140,y-107,280,214,8,0xf811131c);
            Morn.logo(gui,x-128,y-103);
            gui.centeredText(font,"Morn Settings",x,y-97,FG);
            Style.round(gui,x+(profile?4:-127),y-58,123,2,1,Style.accent);
            if(profile && Morn.notice.isEmpty()){
                gui.centeredText(font,Badges.launched?"Sharing needs badges and Morn Presence.":"Sharing needs the integrated companion.",x,y+65,LOW);
            }
            if(!Morn.notice.isEmpty())gui.centeredText(font,Morn.notice,x,y+66,0xffff9988);
            super.extractRenderState(gui,mx,my,dt);
        }
    }
    private void locker(){
        int x=(width-panel())/2,y=top(),w=panel(),h=height-2*y,l=sidebar(),r=stage();
        int mid=x+l,end=x+w-r,area=w-l-r;
        Style.round(g,x,y,w,h,7,0xf30f111a);
        Style.round(g,x+2,y+2,l-4,h-4,6,BG);Style.round(g,end+2,y+2,r-4,h-4,6,BG);
        thumb(BADGE,x+3,y+2,20,20,192,192,1);g.text(font,"Locker",x+23,y+8,FG,false);
        int step=max(10,min(18,(h-53)/(TABS.length+2)));
        for(int i=0;i<TABS.length;i++){
            int index=i;btn(TABS[i],x+4,y+26+step*i,l-8,step-1,i==tab,()->open(index));
        }
        btn("Skins",x+4,y+26+step*TABS.length,l-8,step-1,false,()->minecraft.gui.setScreen(new Studio(this)));
        btn("Settings",x+4,y+26+step*(TABS.length+1),l-8,step-1,false,this::settings);
        btn("Done",x+4,y+h-24,l-8,19,true,this::onClose);
        btn(sort?"Reset":"A-Z",end-34,y+4,30,18,sort,()->{sort=!sort;page=0;});
        var list=items();
        int start=25,cw=area/3,ch=(h-start-23)/3;
        if(list.isEmpty())title(tab==CREATORS && query.isEmpty() ? "Unlock capes in Morn" : "No matches",mid,y+start+18,area,LOW);
        for(int i=0;i<9&&i+9*page<list.size();i++){
            int n=list.get(i+9*page),px=mid+i%3*cw+2,py=y+start+i/3*ch;
            var hit=new Target(px,py,cw-4,ch-3,()->{
                Morn.notice="";
                selection=n;reverse=ITEMS[n].slot().equals("back");
            });
            hits.add(hit);
            boolean focused=selection==n;
            tile(hit,focused,-1-i);
            if(fit.dressed().has(n))box(px+4,py+4,4,4,0xff3ce097);
            int side=min(cw-10,ch-17);
            g.enableScissor(px,py,px+cw-4,py+ch-14);
            item(n,px+(cw-4)/2,py+(ch-14)/2,side);
            g.disableScissor();
            title(label(n),px+1,py+ch-13,cw-6,focused?ACTIVE:FG);
        }
        btn("<",mid+3,y+h-20,22,16,false,()->advance(-1));
        title((page+1)+"/"+max(1,(list.size()+8)/9),mid+26,y+h-16,area-52,LOW);
        btn(">",end-25,y+h-20,22,16,false,()->advance(1));
        btn("×",x+w-21,y+4,17,16,false,this::onClose);
        var tag=Catalog.display(minecraft.getUser().getProfileId(),Component.literal(font.plainSubstrByWidth(minecraft.getUser().getName(),r-42)));
        g.text(font,tag,end+6,y+8,FG,false);
        int panelEnd=y+h-56;
        g.fillGradient(end+5,y+24,x+w-5,panelEnd,0xff232430,0xff303342);
        if(minecraft.player!=null){
            var renderer=minecraft.getEntityRenderDispatcher().getRenderer(minecraft.player);
            if(renderer.createRenderState(minecraft.player,1f) instanceof AvatarRenderState state){
                state.shadowPieces.clear();state.outlineColor=0;state.nameTag=null;
                state.bodyRot=rotation.follow((reverse?0:180)+Math.clamp((end+r*.5f-mx)*.4f,-36f,36f),90);
                state.yRot=0;state.xRot=0;state.scale=1;
                boolean pet=catVisible();
                var tilt=new Quaternionf().rotateX(.07f);
                g.entity(state,min((panelEnd-y-28)*(pet?.35f:.41f),(r-12)*.36f),new Vector3f(0,pet?1.15f:.94f,0),
                    new Quaternionf().rotateZ((float)PI).mul(tilt),tilt,end+5,y+24,x+w-5,panelEnd);
                hits.add(new Target(end+5,y+24,r-10,panelEnd-y-24,()->reverse=!reverse));
            }
        }
        if(mx>end+5&&mx<x+w-5&&my>y+24&&my<panelEnd)title("Click to turn",end+5,panelEnd-12,r-10,FG);
        int n=selection;
        if(n>=0){
            String name=label(n);
            String first=font.plainSubstrByWidth(name,r-12);
            title(first,end+4,panelEnd+4,r-8,FG);
            title(name.substring(first.length()),end+4,panelEnd+14,r-8,FG);
            btn(fit.dressed().has(n)?"Unequip":"Equip",end+5,y+h-25,r-10,20,true,this::commit);
        }else title("Select an item",end+4,panelEnd+14,r-8,LOW);
        if(!Morn.notice.isEmpty()){
            box(x+w/2,y+h-33,min(w-8,font.width(Morn.notice)+12),14,0xee141620);
            title(Morn.notice,x+4,y+h-37,w-8,ACTIVE);
        }
    }
    @Override public void extractRenderState(GuiGraphicsExtractor gui,int a,int b,float dt){
        g=gui;mx=a;my=b;hits.clear();
        g.fill(0,0,width,height,0x98050a12);
        locker();
        super.extractRenderState(gui,a,b,dt);
        g=null;
    }
}

