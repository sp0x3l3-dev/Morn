package app.morn.client;

import java.util.*;
import io.github.kosmx.emotes.main.EmoteHolder;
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
    private static final String[] TABS={"All items","Cloaks","Headwear","Bodywear","Pets","Emotes"};
    private static final int FG=0xfffafbff,LOW=0xffbac0d1,ACTIVE=0xff42d8ed,BG=0xff191b24;
    private static final Identifier[] RINGS=new Identifier[9];
    static { for(int i=0;i<9;i++) RINGS[i]=Identifier.fromNamespaceAndPath("morn","textures/ring"+i+".png"); }
    record Target(int x,int y,int w,int h,Runnable fn){
        boolean inside(double a,double b){return a>=x&&a<x+w&&b>=y&&b<y+h;}
    }
    private final List<Target> hits=new ArrayList<>();
    private final List<Addon> extras;
    private final Screen parent;
    private final Screen original;
    private boolean radial,sort,reverse;
    private int group,page,slot,tab,section,mx,my,cx,cy,radius;
    private EditBox filter;
    private String query="";
    private static boolean originalRequested;
    private GuiGraphicsExtractor g;
    Wardrobe(Screen parent,boolean wheel){this(parent,wheel,null);}
    private Wardrobe(Screen parent,boolean wheel,Screen source){
        super(Component.literal("Morn Locker"));
        this.parent=parent;radial=wheel;original=source;
        Morn.notice="";Catalog.load();extras=Catalog.installed();
    }
    public static Screen intercept(Screen next){
        var mc=Minecraft.getInstance();
        if(!originalRequested && mc!=null && mc.player!=null && Morn.wallet!=null &&
            next instanceof io.github.kosmx.emotes.arch.screen.ingame.FastMenuScreen)
            return new Wardrobe(null,true,next);
        return next;
    }
    private void nativeMenu(){
        originalRequested=true;
        try{minecraft.gui.setScreen(original);}finally{originalRequested=false;}
    }
    @Override public boolean isPauseScreen(){return false;}
    @Override public void onClose(){minecraft.gui.setScreen(parent);}
    @Override public void removed(){selection=demo=-1;super.removed();}
    @Override public void tick(){if(minecraft.player==null||!minecraft.player.isAlive())minecraft.gui.setScreen(null);}
    private void open(int n){
        tab=n;section=1;page=0;query="";selection=demo=-1;
        radial=false;reverse=false;Morn.notice="";rebuildWidgets();
    }
    private void wheel(){selection=demo=-1;group=page=0;radial=true;rebuildWidgets();}
    private int panel(){return min(width-8,550);}
    private int sidebar(){return max(68,panel()/5);}
    private int top(){return max(4,(height-350)/2);}
    private int stage(){return panel()*28/100;}
    @Override protected void init(){
        hits.clear();
        if(radial)return;
        filter=addRenderableWidget(new EditBox(font,(width-panel())/2+sidebar()+4,top()+5,
            panel()-sidebar()-stage()-42,16,Component.literal("Search locker")));
        filter.setHint(Component.literal("Search…"));
        filter.setValue(query);
        filter.setResponder(s->{query=s;page=0;});
    }
    private boolean emotes(){return tab==5;}
    private String emoteName(int i){return i<ALL.length?ALL[i].name():extras.get(i-ALL.length).name();}
    private String label(int i){return emotes()?emoteName(i):ITEMS[i].name();}
    private List<Integer> items(boolean ring){
        if(ring)return pageItems(fit,group,extras);
        List<Integer> out=emotes()?pageItems(fit,section,extras):new ArrayList<>();
        if(!emotes()){
            if(Morn.creator&&(tab==0||tab==1))out.add(BANNER);
            for(int i=0;i<BANNER;i++)if(tab==0||ITEMS[i].group().equals(TABS[tab]))out.add(i);
        }
        String text=query.toLowerCase(Locale.ROOT);
        if(!text.isEmpty())out.removeIf(i->!label(i).toLowerCase(Locale.ROOT).contains(text));
        if(sort)out.sort(Comparator.comparing(this::label));
        return out;
    }
    private void play(int i){
        if(i<ALL.length){
            if(Catalog.play(i))minecraft.gui.setScreen(null);
            return;
        }
        var holder=EmoteHolder.getEmoteFromUuid(extras.get(i-ALL.length).id());
        if(holder==null){Morn.notice="Emote unavailable. Reopen the wheel.";return;}
        // Imported files have no verified music category.
        var clip=holder.getEmote();
        if(EmoteHolder.playEmote(minecraft.player,EmoteHolder.hasSound(clip)?EmoteHolder.withoutSound(clip):clip))
            minecraft.gui.setScreen(null);
        else Morn.notice="Emotecraft couldn't play that emote.";
    }
    private void playSlot(int index){
        var list=items(true);
        if(index>=0&&page*8+index<list.size())play(list.get(page*8+index));
    }
    private void advance(int delta){
        int pages=max(1,(items(radial).size()+(radial?7:8))/(radial?8:9));
        if(radial && (page+delta<0||page+delta>=pages)){
            group=floorMod(group+delta,GROUPS.length);
            page=delta<0?(items(true).size()-1)/8:0;
        }else page=floorMod(page+delta,pages);
    }
    private void commit(){
        if(emotes()&&demo>=0){
            if(Catalog.commit(fit.equip(slot,demo,extras)))Morn.notice="Saved to slot "+(slot+1);
        }else if(selection>=0){
            int chosen=selection;
            boolean removing=fit.dressed().has(chosen);
            if(Catalog.commit(fit.toggle(chosen)))selection=removing?-1:chosen;
        }
    }
    private int hovered(double x,double y){return sector(x,y,cx,cy,radius);}
    static int sector(double x,double y,int cx,int cy,int radius){
        if(radius<=0)return -1;
        double dist=hypot(x-cx,y-cy);
        if(dist<radius*.39||dist>radius)return -1;
        return floorMod((int)floor(atan2(x-cx,cy-y)*4/PI+.5),8);
    }
    static boolean click(MouseButtonEvent event,List<Target> actions,Runnable blur,boolean radial,
                         int cx,int cy,int radius,java.util.function.IntConsumer play){
        if(event.button()!=MOUSE_BUTTON_LEFT)return false;
        for(Target target:actions)if(target.inside(event.x(),event.y())){
            blur.run();
            target.fn.run();
            return true;
        }
        if(!radial)return false;
        int slot=sector(event.x(),event.y(),cx,cy,radius);
        if(slot>=0)play.accept(slot);
        return true;
    }
    @Override public boolean mouseClicked(MouseButtonEvent e,boolean twice){
        return click(e,hits,this::clearFocus,radial,cx,cy,radius,this::playSlot)||super.mouseClicked(e,twice);
    }
    @Override public boolean mouseScrolled(double x,double y,double dx,double dy){
        if(dy!=0)advance(dy>0?-1:1);return true;
    }
    static int number(KeyEvent event){
        int key=event.key();
        return key>=KEY_1 && key<=KEY_8 ? key-KEY_1 : -1;
    }
    static int arrow(KeyEvent event){
        return event.key()==KEY_LEFT ? -1 : event.key()==KEY_RIGHT ? 1 : 0;
    }
    @Override public boolean keyPressed(KeyEvent e){
        int index=number(e);
        if(!radial&&emotes()&&!filter.isFocused()&&index>=0){slot=index;return true;}
        if(radial && index>=0){playSlot(index);return true;}
        if(radial && arrow(e)!=0){advance(arrow(e));return true;}
        return super.keyPressed(e);
    }
    private void title(String text,int x,int y,int w,int color){
        g.centeredText(font,font.plainSubstrByWidth(text,max(1,w-2)),x+w/2,y,color);
    }
    private void btn(String text,int x,int y,int w,int h,boolean chosen,Runnable action){
        var hit=new Target(x,y,w,h,action);hits.add(hit);
        boolean hot=hit.inside(mx,my);
        g.fill(x,y,x+w,y+h,hot?0xff42465c:chosen?0xff144355:0xff262935);
        title(text,x,y+h/2-4,w,chosen?ACTIVE:FG);
    }
    private void thumb(Identifier id,int x,int y,int w,int h,int tw,int th,int frames){
        int row=(int)((System.nanoTime()/100000000L)%frames);
        g.blit(RenderPipelines.GUI_TEXTURED,id,x,y,0f,row*(float)th,w,h,tw,th,tw,th*frames);
    }
    private void box(int x,int y,int w,int h,int color){g.fill(x-w/2,y-h/2,x-w/2+w,y-h/2+h,color);}
    private void bar(int x,int y,int ex,int ey,int size,int color){
        int n=max(1,max(abs(ex-x),abs(ey-y))/max(1,size/2));
        for(int k=0;k<=n;k++)box(x+(ex-x)*k/n,y+(ey-y)*k/n,size,size,color);
    }
    private void figure(int i,int x,int y,int height){
        if(i>=ALL.length){
            var holder=EmoteHolder.getEmoteFromUuid(extras.get(i-ALL.length).id());
            Identifier icon=holder==null?null:holder.getIconIdentifier();
            int size=max(8,height*3/4);
            if(icon!=null)thumb(icon,x-size/2,y-size/2,size,size,1,1,1);
            else title(emoteName(i),x-size/2,y-4,size,ACTIVE);
            return;
        }
        var r=ALL[i];var a=r.sample((System.nanoTime()/1000000L%3600000)/50f);
        float u=height/38f;
        int dim=max(2,round(4*u));
        box(x,y-round(12*u),2*dim,2*dim,0xffe1e5ea);
        box(x,y-round(2*u),2*dim,3*dim,0xff8995a9);
        for(int j=0;j<4;j++){
            boolean arm=j<2;
            int sign=j%2==0?-1:1;
            int px=x+sign*round((arm?6:2)*u),py=y+round((arm?-6:4)*u);
            double pitch=toRadians(a[arm?1+2*j:5+j]),roll=arm?toRadians(a[2+2*j]):0;
            for(int k=0;k<2;k++){
                int ex=px+(int)round(6*u*(sin(roll)*cos(pitch)+.48*sin(pitch)));
                int ey=py+(int)round(6*u*(cos(roll)*cos(pitch)-.15*sin(pitch)));
                bar(px,py,ex,ey,dim,k==0?0xff9ca7b8:0xffced4dd);
                px=ex;py=ey;pitch+=toRadians(a[j+9]);
            }
        }
        if(r.prop().equals("drums")){
            for(int k=-1;k<=1;k+=2)box(x+k*2*dim,y+round(a[k<0?14:15]),3*dim,2*dim,0xff199fc4);
            box(x,y+2*dim,3*dim,3*dim,0xffeeeeee);
        }else if(r.prop().equals("keys")){
            bar(x-2*dim,y+dim,x+2*dim,y+4*dim,1,FG);bar(x+2*dim,y+dim,x-2*dim,y+4*dim,1,FG);
            box(x,y+dim,8*dim,dim,0xffdb325b);box(x,y+dim-1,7*dim,1,FG);
        }
    }
    private void item(int i,int x,int y,int size){
        var it=ITEMS[i];
        float u=size/(it.slot().equals("wings")?36f:it.group().equals("Headwear")?12f:18f);
        float ax=0,ay=0;
        for(float[] a:it.boxes()){ax+=a[0];ay+=a[1];}
        ax/=it.boxes().length;ay/=it.boxes().length;
        for(float[] a:it.boxes()){
            int px=x+round((a[0]-ax)*u),py=y-round((a[1]-ay)*u);
            int w=max(1,round(a[3]*u)),h=max(1,round(a[4]*u)),id=(int)a[8];
            box(px,py,w,h,0xff000000|(int)a[6]);
            if(id>=0)thumb(PRINTS[id],px-w/2,py-h/2,w,h,80,128,id<5?1:16);
        }
    }
    private void radial(){
        var list=items(true);
        radius=min((width-8)/2,(height-66)/2);cx=width/2;cy=height/2-8;
        int active=hovered(mx,my);
        thumb(RINGS[8],cx-radius,cy-radius,2*radius,2*radius,512,512,1);
        if(active>=0)thumb(RINGS[active],cx-radius,cy-radius,2*radius,2*radius,512,512,1);
        for(int i=0;i<8&&i+page*8<list.size();i++){
            double s=sin(i*PI/4),c=cos(i*PI/4);
            figure(list.get(i+page*8),cx+(int)(radius*.68*s),cy-(int)(radius*.68*c),radius*42/100);
            g.centeredText(font,""+(i+1),cx+(int)(radius*.9*s),cy-(int)(radius*.9*c)-4,i==active?FG:LOW);
        }
        int size=radius/2;
        thumb(BADGE,cx-size/2,cy-size/2,size,size,192,192,1);
        int top=cy-radius-20,y=cy+radius+3;
        btn("<",cx-87,top,18,16,false,()->advance(-1));
        btn(GROUPS[group]+(list.size()>8?"  "+(page+1)+"/"+((list.size()+7)/8):"")+"  ›",cx-65,top,130,16,true,()->{
            group=(group+1)%GROUPS.length;page=0;Morn.notice="";
        });
        btn(">",cx+69,top,18,16,false,()->advance(1));
        title(!Morn.notice.isEmpty()?Morn.notice:list.isEmpty()?"No installed Emotecraft extras":
            active<0||page*8+active>=list.size()?"Click or press 1–8":emoteName(list.get(page*8+active)),0,y,width,FG);
        btn("Settings",4,4,48,16,false,this::settings);
        btn("Equip Emotes",cx-50,y+12,100,18,true,()->open(5));
        btn(Morn.wallet.mute?"Muted":"Music",cx+54,y+12,46,18,false,()->{Morn.wallet.mute=!Morn.wallet.mute;Morn.persist();});
        if(original!=null)btn("Native",cx-100,y+12,46,18,false,this::nativeMenu);
    }
    private void settings(){
        minecraft.gui.setScreen(new Preferences(this));
    }
    private static final class Preferences extends Screen {
        private final Wardrobe owner;
        Preferences(Wardrobe owner){super(Component.literal("Morn display"));this.owner=owner;}
        @Override public boolean isPauseScreen(){return false;}
        @Override public void onClose(){minecraft.gui.setScreen(owner);}
        private void option(String label,int y,Runnable task){
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                Component.literal(label),b->task.run()).bounds(width/2-115,height/2+y,230,20).build());
        }
        @Override protected void init(){
            var w=Morn.wallet;
            option("Inventory button: "+(w.hideInventory?"Off":"On"),-39,()->{
                w.hideInventory=!w.hideInventory;Morn.persist();rebuildWidgets();
            });
            option("Show and share Morn badges: "+(w.hideBadge?"Off":"On"),-14,()->{
                w.hideBadge=!w.hideBadge;Morn.persist();Badges.tick(minecraft);rebuildWidgets();
            });
            option("Done",48,this::onClose);
        }
        @Override public void extractRenderState(GuiGraphicsExtractor gui,int mx,int my,float dt){
            int x=width/2,y=height/2;
            gui.fill(x-130,y-72,x+130,y+78,BG);
            gui.centeredText(font,"Morn display",x,y-59,FG);
            gui.centeredText(font,"Badges need a compatible server.",x,y+12,LOW);
            gui.centeredText(font,"Open the wheel to return here.",x,y+25,LOW);
            super.extractRenderState(gui,mx,my,dt);
        }
    }
    private void locker(){
        int x=(width-panel())/2,y=top(),w=panel(),h=height-2*y,l=sidebar(),r=stage();
        int mid=x+l,end=x+w-r,area=w-l-r;
        g.fill(x,y,x+w,y+h,0xff11121a);
        g.fill(x+2,y+2,mid-2,y+h-2,BG);g.fill(end+2,y+2,x+w-2,y+h-2,BG);
        thumb(BADGE,x+3,y+2,20,20,192,192,1);g.text(font,"Locker",x+23,y+8,FG,false);
        for(int i=0;i<TABS.length;i++){
            int index=i;btn(TABS[i],x+4,y+26+18*i,l-8,16,i==tab,()->open(index));
        }
        btn("Skins",x+4,y+134,l-8,16,false,()->minecraft.gui.setScreen(new Studio(this)));
        btn("Settings",x+4,y+152,l-8,16,false,this::settings);
        btn("Wheel",x+4,y+h-24,l-8,19,true,this::wheel);
        btn(sort?"Reset":"A-Z",end-34,y+4,30,18,sort,()->{sort=!sort;page=0;});
        if(emotes())btn(GROUPS[section]+"  ›",mid+3,y+25,area-6,15,true,()->{
            section=(section+1)%GROUPS.length;page=0;
        });
        var list=items(false);
        int start=emotes()?43:25,cw=area/3,ch=(h-start-23)/3;
        if(list.isEmpty())title("No matches",mid,y+start+18,area,LOW);
        for(int i=0;i<9&&i+9*page<list.size();i++){
            int n=list.get(i+9*page),px=mid+i%3*cw+2,py=y+start+i/3*ch;
            var hit=new Target(px,py,cw-4,ch-3,()->{
                Morn.notice="";
                if(emotes()){demo=n;since=System.nanoTime();filter.setFocused(false);}
                else {selection=n;reverse=ITEMS[n].slot().equals("back");}
            });
            hits.add(hit);
            boolean focused=(emotes()?demo:selection)==n;
            g.fill(px,py,px+cw-4,py+ch-3,hit.inside(mx,my)?0xff36394c:0xff222430);
            if(focused)g.outline(px,py,cw-4,ch-3,ACTIVE);
            if(!emotes()&&fit.dressed().has(n))box(px+4,py+4,4,4,0xff3ce097);
            int side=min(cw-10,ch-17);
            g.enableScissor(px,py,px+cw-4,py+ch-14);
            if(emotes())figure(n,px+(cw-4)/2,py+(ch-14)/2,side);
            else item(n,px+(cw-4)/2,py+(ch-14)/2,side);
            g.disableScissor();
            title(label(n),px+1,py+ch-13,cw-6,focused?ACTIVE:FG);
        }
        btn("<",mid+3,y+h-20,22,16,false,()->advance(-1));
        title((page+1)+"/"+max(1,(list.size()+8)/9),mid+26,y+h-16,area-52,LOW);
        btn(">",end-25,y+h-20,22,16,false,()->advance(1));
        btn("×",x+w-21,y+4,17,16,false,this::onClose);
        var tag=Catalog.display(minecraft.getUser().getProfileId(),Component.literal(font.plainSubstrByWidth(minecraft.getUser().getName(),r-42)));
        g.text(font,tag,end+6,y+8,FG,false);
        int panelEnd=y+h-(emotes()?74:56);
        g.fillGradient(end+5,y+24,x+w-5,panelEnd,0xff232430,0xff303342);
        if(minecraft.player!=null){
            var renderer=minecraft.getEntityRenderDispatcher().getRenderer(minecraft.player);
            if(renderer.createRenderState(minecraft.player,1f) instanceof AvatarRenderState state){
                state.shadowPieces.clear();state.outlineColor=0;state.nameTag=null;
                state.bodyRot=(reverse?0:180)+Math.clamp((end+r*.5f-mx)*.4f,-36f,36f);
                state.yRot=0;state.xRot=0;state.scale=1;
                var tilt=new Quaternionf().rotateX(.07f);
                g.entity(state,min((panelEnd-y-28)*.41f,(r-12)*.36f),new Vector3f(0,.94f,0),
                    new Quaternionf().rotateZ((float)PI).mul(tilt),tilt,end+5,y+24,x+w-5,panelEnd);
                hits.add(new Target(end+5,y+24,r-10,panelEnd-y-24,()->reverse=!reverse));
            }
        }
        if(mx>end+5&&mx<x+w-5&&my>y+24&&my<panelEnd)title("Click to turn",end+5,panelEnd-12,r-10,FG);
        int n=emotes()?demo:selection;
        if(n>=0){
            String name=label(n);
            String first=font.plainSubstrByWidth(name,r-12);
            title(first,end+4,panelEnd+4,r-8,FG);
            title(name.substring(first.length()),end+4,panelEnd+14,r-8,FG);
            if(emotes()){
                btn("Slot "+(slot+1)+"  ›",end+5,y+h-44,r-10,16,false,()->{slot=(slot+1)%8;Morn.notice="";});
                btn("Play",end+5,y+h-24,(r-12)/2,19,false,()->play(n));
                btn("Save",end+6+(r-12)/2,y+h-24,(r-12)/2,19,true,this::commit);
            }else btn(fit.dressed().has(n)?"Unequip":"Equip",end+5,y+h-25,r-10,20,true,this::commit);
        }else title("Select an item",end+4,panelEnd+14,r-8,LOW);
        if(!Morn.notice.isEmpty()){
            box(x+w/2,y+h-33,min(w-8,font.width(Morn.notice)+12),14,0xee141620);
            title(Morn.notice,x+4,y+h-37,w-8,ACTIVE);
        }
    }
    @Override public void extractRenderState(GuiGraphicsExtractor gui,int a,int b,float dt){
        g=gui;mx=a;my=b;hits.clear();
        g.fill(0,0,width,height,radial?0x63050a12:0x98050a12);
        if(radial)radial();else locker();
        super.extractRenderState(gui,a,b,dt);
        g=null;
    }
}
