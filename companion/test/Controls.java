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
        var spring=new CapeMotion();
        for(int i=0;i<1000;i++){
            var mesh=spring.sample(1,i*.25f,(float)(30+30*Math.sin(i*.06)),0);
            check(mesh.y()[0]==0 && mesh.z()[0]==2.86f);
            for(int j=1;j<=8;j++)check(Math.abs(Math.hypot(mesh.y()[j]-mesh.y()[j-1],mesh.z()[j]-mesh.z()[j-1])-2)<.00001);
        }
        System.out.println("All 8 wheel sectors and keys, navigation, category/equip clicks, presence and 1,000 cape frames passed.");
    }
}
