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
        for(int b:new int[]{0,MOUSE_BUTTON_RIGHT,MOUSE_BUTTON_MIDDLE})
            check(!Wardrobe.click(mouse(8,42,b),actions,()->{}));
        check(Wardrobe.click(mouse(8,42,1),actions,()->{}));
        check(selected[0]==25);
        check(Wardrobe.click(mouse(245,178,1),actions,()->{}));
        check(selected[0]==26);
        check(!Wardrobe.click(mouse(65,42,1),actions,()->{}));
        var local=UUID.randomUUID();var peer=UUID.randomUUID();var other=UUID.randomUUID();
        var active=new HashSet<UUID>();
        check(!Badges.known(peer,local,active,true));
        Badges.apply(active,new Presence.Peer(peer,true));
        check(Badges.known(peer,local,active,true)&&!Badges.known(other,local,active,true));
        check(!Badges.known(peer,local,active,false)&&!Badges.known(local,local,active,false));
        Badges.apply(active,new Presence.Peer(peer,false));check(!Badges.known(peer,local,active,true));
        var defaults=Catalog.Fit.initial();
        check(Morn.JSON.fromJson("{\"wheel\":[0,1,2,3,4,5,6,7],\"gear\":[]}",Catalog.Fit.class).valid());
        var coat=defaults.toggle(0);
        check(coat.toggle(Catalog.BANNER)==coat);
        Morn.creator=true;
        var royal=coat.toggle(Catalog.BANNER);
        check(royal.valid()&&royal.dressed().has(37)&&!royal.dressed().has(0));
        check(royal.toggle(37).dressed().has(0)&&royal.toggle(1).dressed().has(1));
        Morn.creator=false;
        check(!royal.dressed().has(37)&&royal.dressed().has(0));
        check(Catalog.ITEMS.length==90 && coat.valid());
        var wallet=Morn.JSON.fromJson("{\"coins\":150}",Morn.Wallet.class);
        check(wallet.colours==1 && !wallet.classicMenus && !wallet.instantMotion && wallet.coins==150);
        Morn.wallet=wallet;
        check(!Catalog.owned(38)&&coat.toggle(38)==coat);
        Morn.creator=true;
        var purchased=coat.toggle(38).toggle(39).toggle(40).toggle(41);
        check(purchased.valid()&&purchased.gear().length==5);
        Morn.creator=false;
        check(purchased.dressed().gear().length==1);
        wallet.shopUnlocks=5;
        check(EmoteShop.owns(EmoteMotion.CLIPS[0],0));
        check(!EmoteShop.owns(EmoteMotion.CLIPS[8],0));
        check(EmoteShop.owns(EmoteMotion.CLIPS[8],1));
        check(!EmoteShop.owns(EmoteMotion.CLIPS[9],1));
        check(EmoteShop.price(EmoteMotion.CLIPS[8])==100);
        check(purchased.dressed().has(38)&&purchased.dressed().has(40)&&!purchased.dressed().has(39));
        for(int i=0;i<299;i++)check(!wallet.earn());
        check(wallet.earn()&&wallet.coins==175);
        wallet.accent=2;
        Style.configure(wallet);
        check(Style.accent==0xff55e2bf);
        int grass=0xff91bd59,water=0xff3f76e4;
        for(int level=0;level<=2;level++){
            wallet.colours=level;
            Style.configure(wallet);
            check(Style.terrain(0x73ffffff,false)==0x73ffffff);
            check(Style.terrain(0x01202020,true)==0x01202020);
            var night=new org.joml.Vector3f(.04f,.07f,.1f);
            var noon=new org.joml.Vector3f(.43f,.65f,.92f);
            check(Style.sky(night)==night && Style.sky(null)==null);
            if(level==0)check(Style.sky(noon)==noon);
            else check(Style.sky(noon).x()<noon.x() && noon.x()==.43f);
            int g=Style.terrain(grass,false), w=Style.terrain(water,true);
            if(level==0)check(g==grass && w==water);
            else check((g>>8&255)>(grass>>8&255) && (w>>8&255)>(water>>8&255));
            System.out.printf("Preset %d grass %08x water %08x%n",level,g,w);
            for(int i=0;i<10000;i++){
                int colour=i*137198;
                check((Style.terrain(colour,true)>>>24)==(colour>>>24));
                check((Style.terrain(colour,false)>>>24)==(colour>>>24));
            }
        }
        var motion=new Style.Ease();
        check(motion.step(0,28,0)==0);
        float at14=motion.step(20,28,14000000);
        check(at14>0 && at14<20);
        float at28=motion.step(20,28,28000000);
        var lowFps=new Style.Ease();
        lowFps.step(0,28,0);
        check(Math.abs(at28-lowFps.step(20,28,28000000))<.0001);
        check(motion.step(-70,28,900000000)==-70);
        Style.instant=true;
        check(motion.step(5,28,910000000)==5);
        check(Style.mix(0xff151515,0xff4080dd,1)==0xff4080dd);
        check(Style.mix(0xff151515,0xff4080dd,0)==0xff151515);
        var spring=new CapeMotion();
        for(int i=0;i<1000;i++){
            var mesh=spring.sample(1,i*.25f,(float)(30+30*Math.sin(i*.06)),0);
            check(mesh.y()[0]==0 && mesh.z()[0]==2.86f);
            for(int j=1;j<=CapeMotion.N;j++)check(Math.abs(Math.hypot(mesh.y()[j]-mesh.y()[j-1],mesh.z()[j]-mesh.z()[j-1])-CapeMotion.LENGTH)<.00001);
        }
        System.out.println("Colours, easing, old settings, category/equip clicks, presence and 1,000 cape frames passed.");
    }
}
