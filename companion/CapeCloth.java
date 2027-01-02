package app.morn.client;

import app.morn.client.Locker.Blocks;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.resources.Identifier;

// One surface for the local player's Minecraft, creator, import and Locker capes.
public final class CapeCloth {
    private CapeCloth() {}
    private static final float W=CapeMotion.WIDTH, X=W/2;
    public static boolean official(PoseStack s,SubmitNodeCollector c,int light,
                                   AvatarRenderState state,PlayerModel model){
        if(Morn.wallet==null || Morn.wallet.hideCosmetics || state.isInvisible || state.isSpectator
            || !state.showCape || state.isFallFlying || state.skin==null || state.skin.cape()==null
            || CapeWings.equipped(state))return false;
        var player=Minecraft.getInstance().player;
        if(player==null || player.getId()!=state.id || Catalog.cloak())return false;
        s.pushPose();
        try {
            model.body.translateAndRotate(s);
            s.scale(.0625f,-.0625f,.0625f);
            draw(s,c,light,state,null);
        } finally { s.popPose(); }
        return true;
    }
    private static final CapeMotion capeMotion=new CapeMotion();
    static void draw(PoseStack s, SubmitNodeCollector c,int light,AvatarRenderState state,Catalog.Item item){
        boolean official=item==null;
        if(!state.chestEquipment.isEmpty())s.translate(0,0,.64f);
        var player=Minecraft.getInstance().player;
        float stride=0;
        if(player!=null&&SharedCosmetics.local(state)){
            double velocity=player.getDeltaMovement().horizontalDistance();
            stride=(float)Math.min(1,velocity/.15);
            if(player.isSprinting()&&velocity>.025)stride=Math.max(stride,.85f);
        }
        boolean still=Morn.wallet!=null && Morn.wallet.instantMotion;
        var mesh=(SharedCosmetics.local(state)?capeMotion:new CapeMotion()).sample(state.id,still?0:state.ageInTicks,still?0:state.capeLean,
            still?0:state.capeFlap,still?0:stride);
        float half=CapeMotion.DEPTH/2;
        var front=mesh.surface(-half);
        var back=mesh.surface(half);
        int rgb=official?0xffffff:(int)item.boxes()[0][6];
        int id=official?-1:(int)item.boxes()[0][8],count=id<5?1:16;
        var cloth=official?state.skin.cape().texturePath():Attachments.WHITE;
        float frame=CapeMotion.frame(still?0:state.ageInTicks,count);
        // Offset along each row's normal: the thickness doesn't collapse when running.
        c.submitCustomGeometry(s,RenderTypes.entityCutout(cloth),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            int end=CapeMotion.N,side=official?0xffffff:Attachments.shade(rgb,-.16f);
            // Blocks uses a 64-square UV grid. Minecraft capes are 64 by 32.
            float[] fy=front.y(),fz=front.z(),by=back.y(),bz=back.z();
            b.face(-X,fy[0],fz[0],W,0,0,0,by[0]-fy[0],bz[0]-fz[0],0,mesh.normalZ()[0],-mesh.normalY()[0],side,1,0,10,2);
            b.face(-X,by[end],bz[end],W,0,0,0,fy[end]-by[end],fz[end]-bz[end],0,-mesh.normalZ()[end],mesh.normalY()[end],side,11,0,10,2);
            for(int j=1;j<=end;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(-X,fy[j],fz[j],W,0,0,0,fy[j-1]-fy[j],fz[j-1]-fz[j],0,-nz,-ny,rgb,12,2*j,10,2);
                b.vertex(-X,by[j],bz[j],-1,0,0,side,11,2*j+2);
                b.vertex(-X,fy[j],fz[j],-1,0,0,side,12,2*j+2);
                b.vertex(-X,fy[j-1],fz[j-1],-1,0,0,side,12,2*j);
                b.vertex(-X,by[j-1],bz[j-1],-1,0,0,side,11,2*j);
                b.vertex(X,fy[j],fz[j],1,0,0,side,0,2*j+2);
                b.vertex(X,by[j],bz[j],1,0,0,side,1,2*j+2);
                b.vertex(X,by[j-1],bz[j-1],1,0,0,side,1,2*j);
                b.vertex(X,fy[j-1],fz[j-1],1,0,0,side,0,2*j);
            }
        });
        boolean full=!official&&item.moonGlow()&&SharedCosmetics.fullPrint(state);
        int printLight=full?0xf000f0:light;
        if(item==SharedCosmetics.VIDAV)printCape(s,c,printLight,SharedCosmetics.VIDAV_PRINT,mesh,half+.006f,0,1,full,255);
        else if(id>=0)printCape(s,c,printLight,Catalog.PRINTS[id],mesh,half+.006f,frame,count,full,255);
        else c.submitCustomGeometry(s,RenderTypes.entityCutout(cloth),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            for(int j=1;j<=CapeMotion.N;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(X,back.y()[j],back.z()[j],-W,0,0,0,back.y()[j-1]-back.y()[j],back.z()[j-1]-back.z()[j],0,nz,ny,rgb,1,2*j,10,2);
            }
        });
        if(official)return;
        if(id==16)printCape(s,c,0xf000f0,Catalog.PRINTS[17],mesh,half+.018f,frame,count,true,255);
        // The moon follows the same cloth strips. Its single transparent print is
        // full-bright, while the base fabric keeps the world's normal lighting.
        int moon=item.moonGlow()?SharedCosmetics.cloakAlpha(state):0;
        if(moon>0)printCape(s,c,0xf000f0,item==SharedCosmetics.VIDAV?SharedCosmetics.VIDAV_GLOW:Catalog.VIDAV_MOON,mesh,half+.018f,0,1,true,moon);
    }
    private static void printCape(PoseStack s,SubmitNodeCollector c,int light,Identifier texture,CapeMotion.Mesh mesh,
                                  float offset,float frame,int count,boolean emissive,int alpha){
        var layer=emissive?RenderTypes.entityTranslucentEmissive(texture):RenderTypes.entityCutout(texture);
        var back=mesh.surface(offset);
        c.submitCustomGeometry(s,layer,(pose,v)->{
            Blocks b=new Blocks(pose,v,light,alpha);
            float strip=64f/(count*CapeMotion.N);
            for(int j=1;j<=CapeMotion.N;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(X,back.y()[j],back.z()[j],-W,0,0,0,back.y()[j-1]-back.y()[j],back.z()[j-1]-back.z()[j],0,nz,ny,-1,0,frame+(j-1)*strip,64,strip);
            }
        });
    }
}
