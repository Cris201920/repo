/* rasterizador de conferência das prévias dos dragões (z-buffer, normal interpolada, textura nearest, alfa) */
#include <math.h>
#include <stdlib.h>
static inline float mn(float a,float b){return a<b?a:b;} static inline float mx(float a,float b){return a>b?a:b;}
/* v: ntri*3*8 (x,y,z,u,v,nx,ny,nz) em pixels de tela; mode por tri: 0 opaco (alfa>=0.5), 1 mistura, 2 emissivo */
void raster(int ntri,const float*v,const unsigned char*mode,int W,int H,float*col,float*zb,int TW,int TH,const float*tex,const float*light,int phase){
  for(int t=0;t<ntri;t++){ int md=mode[t]; if((md==1)!=(phase==1)) continue; const float*a=v+t*24,*b=a+8,*c=a+16;
    float den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]); if(fabsf(den)<1e-9f) continue;
    int x0=(int)mx(0,floorf(mn(a[0],mn(b[0],c[0])))),x1=(int)mn(W-1,ceilf(mx(a[0],mx(b[0],c[0]))));
    int y0=(int)mx(0,floorf(mn(a[1],mn(b[1],c[1])))),y1=(int)mn(H-1,ceilf(mx(a[1],mx(b[1],c[1]))));
    for(int y=y0;y<=y1;y++) for(int x=x0;x<=x1;x++){ float gx=x+.5f,gy=y+.5f;
      float w0=((b[1]-c[1])*(gx-c[0])+(c[0]-b[0])*(gy-c[1]))/den,w1=((c[1]-a[1])*(gx-c[0])+(a[0]-c[0])*(gy-c[1]))/den,w2=1-w0-w1;
      if(w0<-1e-5f||w1<-1e-5f||w2<-1e-5f) continue; float z=w0*a[2]+w1*b[2]+w2*c[2]; int i=y*W+x; if(z<=zb[i]) continue;
      int ui=(int)floorf(w0*a[3]+w1*b[3]+w2*c[3]),vi=(int)floorf(w0*a[4]+w1*b[4]+w2*c[4]);
      if(ui<0)ui=0; if(ui>=TW)ui=TW-1; if(vi<0)vi=0; if(vi>=TH)vi=TH-1; const float*tx=tex+(vi*TW+ui)*4;
      if(md==0&&tx[3]<.5f) continue; if(md==1&&tx[3]<.02f) continue;
      float nx=w0*a[5]+w1*b[5]+w2*c[5],ny=w0*a[6]+w1*b[6]+w2*c[6],nz=w0*a[7]+w1*b[7]+w2*c[7],l=sqrtf(nx*nx+ny*ny+nz*nz)+1e-9f; nx/=l;ny/=l;nz/=l;
      float d0=mx(0,nx*light[0]+ny*light[1]+nz*light[2]),d1=mx(0,nx*light[3]+ny*light[4]+nz*light[5]);
      float br=mn(1.f,light[6]+light[7]*(d0+d1)); if(md==2) br=1.f; if(md==3) br=br*tx[3]+1.f-tx[3];
      if(md==1){float al=tx[3]; for(int k=0;k<3;k++) col[i*3+k]=col[i*3+k]*(1-al)+tx[k]*br*al;}
      else {for(int k=0;k<3;k++) col[i*3+k]=tx[k]*br; zb[i]=z;} } } }
/* oclusão: fração de raios (hemisfério) bloqueados até dist maxd; tris: n*9; pts: m*3; nrm: m*3 */
void aobake(int n,const float*T,int m,const float*P,const float*N,int nr,const float*R,float maxd,float bias,float*out){
  for(int i=0;i<m;i++){ const float*p=P+i*3,*nn=N+i*3; float hit=0,tot=0; 
    int cnt=0; static int*idx=0; static int cap=0; if(cap<n){idx=(int*)realloc(idx,sizeof(int)*n);cap=n;}
    for(int t=0;t<n;t++){const float*q=T+t*9; int ok=1; for(int k=0;k<3;k++){float lo=mn(q[k],mn(q[3+k],q[6+k])),hi=mx(q[k],mx(q[3+k],q[6+k])); if(lo>p[k]+maxd||hi<p[k]-maxd){ok=0;break;}} if(ok)idx[cnt++]=t;}
    for(int r=0;r<nr;r++){ float d[3]={R[r*3],R[r*3+1],R[r*3+2]}; float c=d[0]*nn[0]+d[1]*nn[1]+d[2]*nn[2]; if(c<.05f) continue; tot+=c;
      float o[3]={p[0]+nn[0]*bias,p[1]+nn[1]*bias,p[2]+nn[2]*bias}; float best=maxd;
      for(int j=0;j<cnt;j++){const float*q=T+idx[j]*9; float e1[3]={q[3]-q[0],q[4]-q[1],q[5]-q[2]},e2[3]={q[6]-q[0],q[7]-q[1],q[8]-q[2]};
        float h[3]={d[1]*e2[2]-d[2]*e2[1],d[2]*e2[0]-d[0]*e2[2],d[0]*e2[1]-d[1]*e2[0]}; float de=e1[0]*h[0]+e1[1]*h[1]+e1[2]*h[2]; if(fabsf(de)<1e-9f) continue; float f=1/de;
        float s[3]={o[0]-q[0],o[1]-q[1],o[2]-q[2]}; float u=f*(s[0]*h[0]+s[1]*h[1]+s[2]*h[2]); if(u<0||u>1) continue;
        float w[3]={s[1]*e1[2]-s[2]*e1[1],s[2]*e1[0]-s[0]*e1[2],s[0]*e1[1]-s[1]*e1[0]}; float vv=f*(d[0]*w[0]+d[1]*w[1]+d[2]*w[2]); if(vv<0||u+vv>1) continue;
        float tt=f*(e2[0]*w[0]+e2[1]*w[1]+e2[2]*w[2]); if(tt>1e-3f&&tt<best) best=tt;}
      hit+=c*(1-best/maxd);} out[i]=tot>0?hit/tot:0; } }
