package app.morn.client;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.minecraft.client.CameraType;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;
import static app.morn.client.EmoteMotion.*;

public final class Emotes {
    private static KeyMapping key;
    private static Clip clip;
    private static int age;
    private static double x,y,z;
    private static int entityId=-1;
    private static Object level;
    private static CameraType previousCamera;
    private static SimpleSoundInstance playing;
    private static final SoundEvent MUSIC=SoundEvent.createVariableRangeEvent(Identifier.fromNamespaceAndPath("morn","moon_bounce"));
    private Emotes() {}
    static void register(){
        key=KeyMappingHelper.registerKeyMapping(new KeyMapping("key.morn.emotes",InputConstants.KEY_B,KeyMapping.Category.INVENTORY));
    }
    static void tick(Minecraft mc){
        while(key.consumeClick()){
            if(clip!=null){stop(mc);continue;}
            if(Morn.wallet!=null && mc.player!=null && mc.level!=null && mc.gui.screen()==null && mc.player.isAlive())
                mc.gui.setScreen(new Menu());
        }
        if(clip==null)return;
        if(!EmoteShop.owns(clip) || mc.player==null || mc.level!=level || mc.player.getId()!=entityId || !mc.player.isAlive()
            || mc.player.isSpectator() || mc.player.isPassenger() || !mc.player.onGround()
            || mc.gui.screen()!=null || !mc.player.getMainHandItem().isEmpty()
            || Math.abs(mc.player.getX()-x)>.09 || Math.abs(mc.player.getY()-y)>.09 || Math.abs(mc.player.getZ()-z)>.09){
            stop(mc);return;
        }
        if(mc.isPaused())return;
        if(!clip.loop()&&age>=clip.duration()){stop(mc);return;}
        if(age>0 && clip.cue(age) && !Morn.wallet.mute && !clip.loop())effectSound(mc);
        if(clip.loop() && age>0 && age%160==0 && !Morn.wallet.mute)startMusic(mc);
        age++;
    }
    private static boolean canStart(Minecraft mc){
        return mc.player!=null && mc.level!=null && mc.player.isAlive() && mc.player.onGround()
            && !mc.player.isPassenger() && !mc.player.isSpectator() && mc.player.getMainHandItem().isEmpty();
    }
    static void begin(Minecraft mc,Clip next){
        if(!EmoteShop.owns(next) || !canStart(mc))return;
        stop(mc);
        clip=next;age=0;level=mc.level;entityId=mc.player.getId();
        x=mc.player.getX();y=mc.player.getY();z=mc.player.getZ();
        previousCamera=mc.options.getCameraType();
        if(previousCamera.isFirstPerson())mc.options.setCameraType(CameraType.THIRD_PERSON_BACK);
        if(next.loop() && !Morn.wallet.mute)startMusic(mc);
    }
    private static void startMusic(Minecraft mc){
        if(playing!=null)mc.getSoundManager().stop(playing);
        playing=SimpleSoundInstance.forUI(MUSIC,1f,.65f);
        mc.getSoundManager().play(playing);
    }
    private static void effectSound(Minecraft mc){
        // Native game audio, not copied store audio. Cue timing comes from the clip.
        mc.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.EXPERIENCE_ORB_PICKUP,1.35f,.45f));
    }
    static void stop(Minecraft mc){
        if(playing!=null){mc.getSoundManager().stop(playing);playing=null;}
        if(clip!=null && previousCamera!=null && previousCamera.isFirstPerson()
            && mc.options.getCameraType()==CameraType.THIRD_PERSON_BACK)mc.options.setCameraType(previousCamera);
        clip=null;age=0;entityId=-1;level=null;previousCamera=null;
    }
    static Clip active(AvatarRenderState state){
        return clip!=null && state.id==entityId && !state.isInvisible && !state.isSpectator ? clip:null;
    }
    static float time(AvatarRenderState state){return age+state.ageInTicks-(float)Math.floor(state.ageInTicks);}
    public static void pose(PlayerModel model,AvatarRenderState state){
        Clip c=active(state);if(c==null)return;
        float t=time(state),weight=blend(c,t);
        float[] p=c.sample(t);
        model.head.xRot+=p[0]*weight;model.head.yRot+=p[1]*weight;
        model.body.xRot+=p[2]*weight;model.body.zRot+=p[3]*weight;
        model.rightArm.xRot+=p[4]*weight;model.rightArm.zRot+=p[5]*weight;
        model.leftArm.xRot+=p[6]*weight;model.leftArm.zRot+=p[7]*weight;
        model.rightLeg.xRot+=p[8]*weight;model.rightLeg.zRot+=p[9]*weight;
        model.leftLeg.xRot+=p[10]*weight;model.leftLeg.zRot+=p[11]*weight;
    }
    static final class Menu extends Screen {
        private static final int PAGE_SIZE=10;
        private int page;
        private int pages(){return (CLIPS.length+PAGE_SIZE-1)/PAGE_SIZE;}
        private void changePage(int delta){page=Math.floorMod(page+delta,pages());hint="Choose a move • B or movement stops playback";rebuildWidgets();}
        private String hint="Choose a move • B or movement stops playback";
        Menu(){super(Component.literal("Morn Emotes"));}
        @Override public boolean isPauseScreen(){return false;}
        @Override protected void init(){
            int left=width/2-126,top=height/2-70;
            for(int i=0;i<PAGE_SIZE && page*PAGE_SIZE+i<CLIPS.length;i++){
                Clip c=CLIPS[page*PAGE_SIZE+i];
                boolean owned=EmoteShop.owns(c);
                addRenderableWidget(Button.builder(Component.literal(c.name()+(owned?(c.loop()?" • Loop":""):" · "+EmoteShop.price(c))),b->{
                    if(!EmoteShop.owns(c)){hint="Locked — buy in launcher Shop for "+EmoteShop.price(c)+" coins.";return;}
                    if(!canStart(minecraft)){hint="Stand on solid ground with an empty main hand.";return;}
                    minecraft.gui.setScreen(null);begin(minecraft,c);
                }).bounds(left+(i%2)*128,top+(i/2)*24,124,22).build());
            }
            addRenderableWidget(Button.builder(Component.literal("Previous"),b->changePage(-1)).bounds(left,top+122,86,20).build());
            addRenderableWidget(Button.builder(Component.literal("Next"),b->changePage(1)).bounds(left+166,top+122,86,20).build());
            addRenderableWidget(Button.builder(Component.literal(Morn.wallet.mute?"Emote audio: Off":"Emote audio: On"),b->{
                Morn.wallet.mute=!Morn.wallet.mute;Morn.persist();rebuildWidgets();
            }).bounds(left,top+145,124,20).build());
            addRenderableWidget(Button.builder(Component.literal("Close"),b->onClose()).bounds(left+128,top+145,124,20).build());
        }
        @Override public void extractRenderState(GuiGraphicsExtractor g,int mx,int my,float dt){
            int x=width/2,y=height/2;
            Style.round(g,x-136,y-105,272,203,8,0xf811131c);
            Morn.logo(g,x-124,y-101);
            g.centeredText(font,"Morn Emotes",x,y-95,0xffff75a7);
            g.centeredText(font,hint,x,y-84,0xffbac0d1);
            g.centeredText(font,(page+1)+" / "+pages(),x,y+58,0xffbac0d1);
            super.extractRenderState(g,mx,my,dt);
        }
    }
}
