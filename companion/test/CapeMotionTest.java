package app.morn.client;
public final class CapeMotionTest {
    static void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
    public static void main(String[] args) {
        check(CapeMotion.DEPTH>0 && CapeMotion.DEPTH<=.5f,"Expected a thin, closed lining");
        check(CapeMotion.moonAlpha(0,false)==51,"Dim moon must stay visible");
        check(CapeMotion.moonAlpha(1_600_000_000L,false)==255,"Peak glow");
        int previous=CapeMotion.moonAlpha(0,false);
        for(long t=0;t<=3_200_000_000L;t+=10_000_000L){
            int glow=CapeMotion.moonAlpha(t,false);
            check(glow==CapeMotion.moonAlpha(t-3_200_000_000L,false),"Moon loop seam");
            check(CapeMotion.moonAlpha(t,true)==153,"Instant motion should keep steady light");
            check(Math.abs(glow-previous)<=3,"Moon brightness jumped");
            previous=glow;
        }
        long peak=1_600_000_000L;
        for(int tick=0;tick<=12000;tick+=10){
            check(CapeMotion.moonAlpha(tick,peak,false)==0,"Daytime glow");
            check(CapeMotion.moonAlpha(tick,0,true)==0,"Daytime reduced glow");
        }
        check(CapeMotion.moonAlpha(18000,peak,false)==255,"Midnight");
        check(CapeMotion.moonAlpha(18000,0,false)==51,"Night pulse");
        check(CapeMotion.moonAlpha(-6000,peak,true)==153,"Clock wraps");
        check(CapeMotion.moonAlpha(42000,peak,false)==255,"Next night");
        int last=0;
        for(int dt=0;dt<=1000;dt++){
            int dusk=CapeMotion.moonAlpha(12000+dt,peak,false);
            int dawn=CapeMotion.moonAlpha(24000-dt,peak,false);
            check(dusk==dawn && dusk>=last && dusk-last<=1,"Twilight fade");
            last=dusk;
        }
        check(last==255,"Dusk reaches full brightness");
        for(int i=0;i<32;i++){
            check(CapeMotion.frame(i,1)==0,"Static texture moved");
            check(CapeMotion.frame(i,16)==(i/2)*4,"Frame selection");
        }
        check(CapeMotion.frame(32,16)==0,"Animation seam");
        for(float lean:new float[]{0,35,80}){
            CapeMotion cape=new CapeMotion();
            var idle=cape.sample(1,0,0,0,0);
            float minHem=Float.POSITIVE_INFINITY,maxHem=Float.NEGATIVE_INFINITY;
            for(int t=1;t<100;t++){
                var run=cape.sample(1,t,lean,8,1);
                check(Math.abs(run.z()[0]-idle.z()[0])<1e-6,"Anchor moved");
                var front=run.surface(-CapeMotion.DEPTH/2);
                var back=run.surface(CapeMotion.DEPTH/2);
                double min=Double.POSITIVE_INFINITY,max=Double.NEGATIVE_INFINITY;
                for(int i=0;i<=CapeMotion.N;i++){
                    check(Math.abs(Math.hypot(back.z()[i]-front.z()[i],back.y()[i]-front.y()[i])-CapeMotion.DEPTH)<.0001,"Thickness collapsed");
                    if(i==0)continue;
                    double dz=run.z()[i]-run.z()[i-1],dy=run.y()[i-1]-run.y()[i];
                    double angle=Math.atan2(dz,dy);min=Math.min(min,angle);max=Math.max(max,angle);
                    check(Math.abs(Math.hypot(dz,dy)-1)<.0001,"Cloth stretched");
                }
                if(t>20){
                    check(max-min>.17,"Cape too rigid while running");
                    minHem=Math.min(minHem,run.z()[CapeMotion.N]);maxHem=Math.max(maxHem,run.z()[CapeMotion.N]);
                }
            }
            check(maxHem-minHem>.4,"Cape hem stopped flowing at steady speed");
            check(maxHem-minHem<.8,"Excessive swinging at steady speed");
            var still=cape.sample(1,100,0,0,0);
            for(int t=101;t<160;t++)still=cape.sample(1,t,0,0,0);
            check(still.z()[CapeMotion.N]<maxHem-2,"Cape did not settle after stopping");
        }
        var moving=new CapeMotion();
        var rest=moving.sample(19,0,0,0,0);
        var start=moving.sample(19,2,0,0,1);
        check(CapeMotion.WIDTH==10 && CapeMotion.N*CapeMotion.LENGTH==16,"Wrong cape cut");
        check(rest.z()[0]==CapeMotion.ANCHOR,"Wrong shoulder anchor");
        check(start.z()[1]-start.z()[0] > start.z()[16]-start.z()[15]+.2f,"Hem did not trail shoulders");
        var fine=new CapeMotion();
        var coarse=new CapeMotion();
        for(int tick=0;tick<100;tick++){
            float effort=tick>0&&tick<=50?1:0;
            var a=coarse.sample(1,tick,0,0,effort);
            if(tick>0)for(int i=3;i>=1;i--)fine.sample(1,tick-i*.25f,0,0,effort);
            var b=fine.sample(1,tick,0,0,effort);
            for(int i=0;i<=CapeMotion.N;i++)
                check(Math.abs(a.z()[i]-b.z()[i])<.0001,"Motion depends on frame rate");
            if(tick==51)check(a.z()[16]>11,"Hem snapped back on stop");
            if(tick==80)check(Math.abs(a.z()[16]-rest.z()[16])<.07,"Did not settle");
        }
        System.out.println("Cape motion: sprint waves, anchored cloth and constant thickness.");
    }
}
