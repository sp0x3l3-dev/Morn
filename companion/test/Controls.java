package app.morn.client;
import static com.mojang.blaze3d.platform.InputConstants.*;
import java.util.*;
import net.minecraft.client.input.*;
import net.minecraft.SharedConstants;
import net.minecraft.server.Bootstrap;
public final class Controls {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static MouseButtonEvent mouse(double x,double y,int b){return new MouseButtonEvent(x,y,new MouseButtonInfo(b,0));}
    static KeyEvent key(int key){return new KeyEvent(key,0,0);}
    public static void main(String[] args){
        SharedConstants.tryDetectVersion();
        Bootstrap.bootStrap();
        int[] selected={-1};
        var actions=List.of(new Wardrobe.Target(5,40,60,16,()->selected[0]=25),new Wardrobe.Target(230,175,80,20,()->selected[0]=26));
        for(int i=0;i<8;i++){
            double angle=i*Math.PI/4;
            var e=mouse(180+68*Math.sin(angle),128-68*Math.cos(angle),1);
            check(Wardrobe.click(e,actions,()->{},true,180,128,100,n->selected[0]=n));
            check(selected[0]==i && Wardrobe.number(key(30+i))==i);
        }
        check(Wardrobe.arrow(key(80))==-1 && Wardrobe.arrow(key(79))==1);
        check(Wardrobe.number(key(KEY_9))==-1 && Wardrobe.number(key(KEY_0))==-1);
        for(int b:new int[]{0,MOUSE_BUTTON_RIGHT,MOUSE_BUTTON_MIDDLE})
            check(!Wardrobe.click(mouse(8,42,b),actions,()->{},false,0,0,0,n->{}));
        check(Wardrobe.click(mouse(8,42,1),actions,()->{},false,0,0,0,n->{}));
        check(selected[0]==25);
        check(Wardrobe.click(mouse(245,178,1),actions,()->{},false,0,0,0,n->{}));
        check(selected[0]==26);
        check(!Wardrobe.click(mouse(65,42,1),actions,()->{},false,0,0,0,n->{}));
        check(Wardrobe.sector(180,128,180,128,100)==-1);
        var local=UUID.randomUUID();var peer=UUID.randomUUID();var other=UUID.randomUUID();
        var active=new HashSet<UUID>();
        check(!Badges.known(peer,local,active,true));
        Badges.apply(active,new Presence.Peer(peer,true));
        check(Badges.known(peer,local,active,true)&&!Badges.known(other,local,active,true));
        check(!Badges.known(peer,local,active,false)&&!Badges.known(local,local,active,false));
        Badges.apply(active,new Presence.Peer(peer,false));check(!Badges.known(peer,local,active,true));
        var defaults=Catalog.Fit.initial();
        var a=new Catalog.Addon(UUID.randomUUID(),"Left");
        var b=new Catalog.Addon(UUID.randomUUID(),"Right");
        var extras=List.of(a,b);
        var expanded=Catalog.pageItems(defaults,1,extras);
        check(expanded.size()==178 && expanded.get(175)==175 && expanded.getLast()==177);
        check(Catalog.pageItems(defaults,2,extras).equals(List.of(176,177)));
        check(Catalog.pageItems(defaults,2,List.of()).isEmpty());
        check(Catalog.pageItems(defaults,0,extras).size()==8);
        var updated=defaults.equip(1,176,extras).toggle(0);
        check(updated.valid() && updated.resolved(extras)[1]==176);
        check(updated.resolved(List.of(b,a))[1]==177 && updated.resolved(List.of(b))[1]==1);
        check(updated.equip(2,176,extras).resolved(extras)[1]==2);
        check(updated.equip(1,175,extras).resolved(extras)[1]==175);
        check(Morn.JSON.fromJson("{\"wheel\":[0,1,2,3,4,5,6,7],\"gear\":[]}",Catalog.Fit.class).valid());
        check(Morn.JSON.fromJson(Morn.JSON.toJson(updated),Catalog.Fit.class).resolved(extras)[1]==176);
        var coat=defaults.toggle(0);
        check(coat.toggle(Catalog.BANNER)==coat);
        Morn.creator=true;
        var royal=coat.toggle(Catalog.BANNER);
        check(royal.valid()&&royal.dressed().has(37)&&!royal.dressed().has(0));
        check(royal.toggle(37).dressed().has(0)&&royal.toggle(1).dressed().has(1));
        Morn.creator=false;
        check(!royal.dressed().has(37)&&royal.dressed().has(0));
        int audible=0;
        for(int i=0;i<Catalog.ALL.length;i++){
            var routine=Catalog.ALL[i];
            String track=Catalog.TRACKS[i];
            check(Catalog.BY_ID.get(Catalog.id(i))==i);
            check(switch(routine.group()){
                case "Dance" -> Set.of("pulse","groove").contains(track);
                case "Instruments" -> routine.prop().equals(track);
                default -> track==null;
            });
            if(track!=null){
                audible++;
                check(Controls.class.getResource("/assets/morn/sounds/"+track+".ogg")!=null);
            }
        }
        check(audible==64);
        System.out.println("176 Morn emotes, installed library, UUID pins, old settings, 64 musical and 112 silent routines passed.");
        var spring=new CapeMotion();
        for(int i=0;i<1000;i++){
            var mesh=spring.sample(1,i*.25f,(float)(30+30*Math.sin(i*.06)),0);
            check(mesh.y()[0]==0 && mesh.z()[0]==2.86f);
            for(int j=1;j<=8;j++)check(Math.abs(Math.hypot(mesh.y()[j]-mesh.y()[j-1],mesh.z()[j]-mesh.z()[j-1])-2)<.00001);
        }
        System.out.println("All 8 wheel sectors and keys, navigation, category/equip clicks, presence and 1,000 cape frames passed.");
    }
}
