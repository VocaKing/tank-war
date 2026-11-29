#include "SteelFrontMode.h"
#include "SteelFrontImpact.h"
#include "SteelFrontPracticeMath.h"
#include "SteelFrontSlice.h"
#include "SteelFrontTrackRender.h"
#include "SteelFrontWeb.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "EngineUtils.h"
#include "Kismet/GameplayStatics.h"
#include "Sound/SoundWave.h"
#include "Sound/SoundAttenuation.h"

#include "Camera/CameraComponent.h"
#include "Camera/PlayerCameraManager.h"
#include "Components/BoxComponent.h"
#include "Components/DecalComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/InputComponent.h"
#include "Components/HierarchicalInstancedStaticMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Canvas.h"
#include "Engine/DirectionalLight.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/PointLight.h"
#include "Engine/PostProcessVolume.h"
#include "Engine/SkyAtmosphere.h"
#include "Engine/SkyLight.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Algo/Unique.h"
#include "Algo/Reverse.h"
#include "Components/MeshComponent.h"
#include "PhysicsEngine/BodyInstance.h"
#include "Misc/Crc.h"
#include "ProceduralMeshComponent.h"

namespace
{
constexpr double RideHeight = 85.0;
constexpr double Boundary = 23400.0;
constexpr double Gravity = 980.0;
constexpr ECollisionChannel GroundChannel = ECC_GameTraceChannel1;
constexpr const TCHAR* CubePath = TEXT("/Engine/BasicShapes/Cube.Cube");

UStaticMeshComponent* AddShape(AActor& Actor, USceneComponent* Parent, UStaticMesh* Mesh,
    UMaterialInterface* Material = nullptr)
{
    auto* Shape = NewObject<UStaticMeshComponent>(&Actor);
    Actor.AddInstanceComponent(Shape);
    if (Parent)
    {
        Shape->SetupAttachment(Parent);
        Shape->SetMobility(Parent->Mobility);
    }
    else Actor.SetRootComponent(Shape);
    Shape->SetStaticMesh(Mesh);
    Shape->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    if (Material) Shape->SetMaterial(0, Material);
    Shape->RegisterComponent();
    return Shape;
}

UStaticMesh* GetBakedMesh(SteelFront::ESection Index)
{
    const TCHAR* Name = SteelFront::SectionNames[Index];
    const FString Path = FString::Printf(TEXT("/Game/Prototype/Quality/Meshes/SM_%s.SM_%s"), Name, Name);
    return LoadObject<UStaticMesh>(nullptr, *Path);
}

UInstancedStaticMeshComponent* AddInstances(AActor& Owner, USceneComponent* Parent, SteelFront::ESection Index,
    bool bGrass)
{
    UStaticMesh* Mesh = GetBakedMesh(Index);
    if (!Mesh) return nullptr;
    auto* Component = bGrass ? NewObject<UHierarchicalInstancedStaticMeshComponent>(&Owner) :
        NewObject<UInstancedStaticMeshComponent>(&Owner);
    Owner.AddInstanceComponent(Component);
    Component->SetupAttachment(Parent);
    Component->SetMobility(Parent->Mobility);
    Component->SetStaticMesh(Mesh);
    Component->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Component->SetCanEverAffectNavigation(false);
    if (bGrass)
    {
        Component->SetCullDistances(5600, 8200);
        Component->SetCastShadow(false);
        // Reserve the ray tracing scene for buildings, terrain and large foliage.
        Component->SetVisibleInRayTracing(false);
        Component->SetAffectDistanceFieldLighting(false);
    }
    Component->RegisterComponent();
    return Component;
}

bool AddSection(AActor& Owner, USceneComponent* Parent, const SteelFront::FSliceMesh& Data,
    SteelFront::ESection Index)
{
    const TCHAR* Name = SteelFront::SectionNames[Index];
    const bool bRoad = Index == SteelFront::Terrain || Index == SteelFront::Decks;
    const bool bBarrier = Index == SteelFront::Walls;
    if (!bBarrier && Index != SteelFront::Decks)
    {
        if (UStaticMesh* Mesh = GetBakedMesh(Index)) AddShape(Owner, Parent, Mesh);
        else return false;
    }
    if (!bRoad && !bBarrier) return true;
    auto* Component = NewObject<UProceduralMeshComponent>(&Owner, FName(Name));
    Owner.AddInstanceComponent(Component);
    Component->SetupAttachment(Parent);
    Component->bUseAsyncCooking = false;
    Component->bUseComplexAsSimpleCollision = bRoad || bBarrier;
    Component->SetCollisionEnabled((bRoad || bBarrier) ? ECollisionEnabled::QueryAndPhysics : ECollisionEnabled::NoCollision);
    Component->SetCollisionResponseToAllChannels(bBarrier ? ECR_Block : ECR_Ignore);
    // Terrain and bridge tops are followed by the suspension. Structure proxies block the hull box.
    if (bRoad)
    {
        Component->SetCollisionResponseToChannel(GroundChannel, ECR_Block);
        Component->SetCollisionResponseToChannel(ECC_Visibility, ECR_Block);
        Component->SetCollisionResponseToChannel(ECC_Camera, ECR_Block);
        Component->SetCollisionResponseToChannel(ECC_PhysicsBody,ECR_Block);
        // Keep legacy pawn sweeps from colliding with the road surface.
    }
    if (bBarrier) Component->SetCollisionResponseToChannel(GroundChannel, ECR_Ignore);
    Component->SetCollisionObjectType(ECC_WorldStatic);
    Component->SetHiddenInGame(true);
    Component->SetCastShadow(false);
    Component->RegisterComponent();
    Component->CreateMeshSection_LinearColor(0, Data.Positions, Data.Indices, Data.Normals,
        {}, {}, {}, {}, {}, {}, true, false);
    return true;
}

bool GroundAt(UWorld& World, const FVector& Point, const AActor* Ignore, double& Height)
{
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontGround), true, Ignore);
    FHitResult Hit;
    if (!World.LineTraceSingleByChannel(Hit, Point + FVector(0, 0, 220),
        Point - FVector(0, 0, 1700), GroundChannel, Query)) return false;
    Height = Hit.ImpactPoint.Z;
    return true;
}

void AddFiringLane(AActor& Environment, USceneComponent& Root, const FVector& Spawn, const FRotator& Heading)
{
    UWorld& World = *Environment.GetWorld();
    auto* Cube = LoadObject<UStaticMesh>(nullptr, CubePath);
    auto* Wood = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Structure_wood.M_Structure_wood"));
    auto* Paint = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Structure_paintwhite.M_Structure_paintwhite"));
    if (!Cube || !Wood || !Paint) return;
    TArray<FTransform> Timbers, Caps;
    const FVector Forward = Heading.Vector();
    const FVector Right = FRotationMatrix(Heading).GetUnitAxis(EAxis::Y);
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontRangeFurniture), true);
    const auto Place = [&](FVector Point, double Along, double Across, double Height,
        double Base, TArray<FTransform>& Instances)
    {
        double Ground;
        if (!GroundAt(World, Point, nullptr, Ground)) return;
        Point.Z = Ground;
        FHitResult Hit;
        if (World.LineTraceSingleByChannel(Hit, Point + FVector(0, 0, 180),
            Point + FVector(0, 0, 12), ECC_Visibility, Query)) return;
        Point.Z += Base + Height * 0.5;
        Instances.Emplace(Heading, Point, FVector(Along, Across, Height) / 100.0);
    };
    // Low posts define the firing lane without blocking the long sightline.
    for (const double Side : {-1.0, 1.0})
    {
        for (int32 Index = 0; Index < 8; ++Index)
        {
            const FVector Point = Spawn + Forward * (550.0 + Index * 370.0) + Right * (720.0 * Side);
            Place(Point, 12, 12, 62, 0, Timbers);
            Place(Point, 15, 15, 17, 49, Caps);
        }
        const FVector Point = Spawn - Forward * 180.0 + Right * (550.0 * Side);
        Place(Point, 200, 26, 6, 3, Caps);
        Place(Point + Right * (95.0 * Side), 27, 90, 49, 0, Timbers);
    }
    const auto AddBatch = [&](UMaterialInterface* Material, const TArray<FTransform>& Instances)
    {
        if (Instances.IsEmpty()) return;
        auto* Batch = NewObject<UInstancedStaticMeshComponent>(&Environment);
        Environment.AddInstanceComponent(Batch);
        Batch->SetupAttachment(&Root);
        Batch->SetMobility(EComponentMobility::Static);
        Batch->SetStaticMesh(Cube);
        Batch->SetMaterial(0, Material);
        Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Batch->SetCanEverAffectNavigation(false);
        Batch->SetCullDistances(9500, 13000);
        Batch->RegisterComponent();
        Batch->AddInstances(Instances, false);
    };
    AddBatch(Wood, Timbers);
    AddBatch(Paint, Caps);
}

double Ease(double Rate, double Step)
{
    return 1.0 - FMath::Exp(-Rate * Step);
}

void AddLighting(UWorld& World, const FString& MapId, const FString& Weather)
{
    FActorSpawnParameters Params;
    FString RenderProfile = TEXT("Balanced");
    FParse::Value(FCommandLine::Get(), TEXT("SFRenderProfile="), RenderProfile);
    const bool bPerformance = RenderProfile == TEXT("Performance");
    const bool bQuality = RenderProfile == TEXT("Quality");
    const bool bDesert = MapId == TEXT("desert"), bForest = MapId == TEXT("forest");
    const bool bWet = Weather == TEXT("wet"), bOvercast = Weather == TEXT("overcast");
    const FVector SunDirection = bDesert ? FVector(0.56, -0.31, 0.77) :
        bForest ? FVector(0.64, 0.31, 0.50) : FVector(0.377, 0.555, 0.742);
    const float SunIntensity = (bDesert ? 8.f : bForest ? 5.2f : 7.f) *
        (bWet ? 0.45f : bOvercast ? 0.56f : 1.f);
    const FLinearColor SunColor = bDesert ? FLinearColor(1.f, 0.88f, 0.71f) :
        bForest ? FLinearColor(0.92f, 0.97f, 1.f) : FLinearColor(0.993f, 1.f, 0.909f);
    if (auto* Sun = World.SpawnActor<ADirectionalLight>(FVector::ZeroVector, (-SunDirection).Rotation(), Params))
    {
        auto* Light = CastChecked<UDirectionalLightComponent>(Sun->GetLightComponent());
        Light->SetMobility(EComponentMobility::Movable);
        Light->SetAtmosphereSunLight(true);
        Light->SetIntensity(SunIntensity);
        Light->SetLightColor(SunColor, false);
        Light->SetLightSourceAngle(bWet || bOvercast ? 2.1f : bForest ? 1.2f : 0.72f);
    }
    World.SpawnActor<ASkyAtmosphere>();
    if (auto* Sky = World.SpawnActor<ASkyLight>())
    {
        USkyLightComponent* Light = Sky->GetLightComponent();
        Light->SetMobility(EComponentMobility::Movable);
        Light->SetIntensity(bWet || bOvercast ? 1.2f : 1.0f);
        Light->SetRealTimeCaptureEnabled(false);
        Light->RecaptureSky();
    }
    if (auto* Fog = World.SpawnActor<AExponentialHeightFog>())
    {
        auto* Component = Fog->FindComponentByClass<UExponentialHeightFogComponent>();
        const float ClearDensity = bDesert ? 0.008f : bForest ? 0.0165f : 0.0105f;
        Component->SetFogDensity(bWet ? ClearDensity + 0.019f : bOvercast ? ClearDensity + 0.011f : ClearDensity);
        Component->SetFogHeightFalloff(bForest ? 0.46f : 0.31f);
        Component->SetFogInscatteringColor(bDesert ? FLinearColor(0.60f, 0.50f, 0.36f) :
            bForest ? FLinearColor(0.39f, 0.49f, 0.52f) : FLinearColor(0.43f, 0.51f, 0.60f));
        Component->SetStartDistance(bForest ? 1100.0f : 650.0f);
        Component->SetVolumetricFog(true);
    }
    if (auto* Volume = World.SpawnActor<APostProcessVolume>())
    {
        Volume->bUnbound = true;
        FPostProcessSettings& Settings = Volume->Settings;
        Settings.bOverride_LumenSceneLightingQuality = true;
        Settings.LumenSceneLightingQuality = bQuality ? 1.8f : bPerformance ? 1.0f : 1.22f;
        Settings.bOverride_LumenSceneDetail = true;
        Settings.LumenSceneDetail = bQuality ? 1.45f : 1.0f;
        Settings.bOverride_LumenFinalGatherQuality = true;
        Settings.LumenFinalGatherQuality = bQuality ? 1.65f : bPerformance ? 1.0f : 1.22f;
        Settings.bOverride_BloomIntensity = true;
        Settings.BloomIntensity = 0.32f;
        Settings.bOverride_BloomThreshold = true;
        Settings.BloomThreshold = 1.15f;
        Settings.bOverride_AmbientOcclusionIntensity = true;
        Settings.AmbientOcclusionIntensity = 0.90f;
        Settings.bOverride_AmbientOcclusionRadius = true;
        Settings.AmbientOcclusionRadius = 160.0f;
        Settings.bOverride_VignetteIntensity = true;
        Settings.VignetteIntensity = 0.22f;
        Settings.bOverride_SceneFringeIntensity = true;
        Settings.SceneFringeIntensity = 0.0f;
        Settings.bOverride_MotionBlurAmount = true;
        Settings.MotionBlurAmount = 0.0f;
    }
}

void MoveTracer(AActor& Tracer, const FVector& Position, const FVector& Velocity, double Travel)
{
    const double Length = FMath::Clamp(Travel, 1.0, 400.0);
    const FVector Direction = Velocity.GetSafeNormal();
    Tracer.SetActorLocationAndRotation(Position - Direction * (Length * 0.5), Direction.Rotation());
    Tracer.SetActorScale3D(FVector(Length * 0.01, 0.025, 0.025));
}

AActor* SpawnTracer(UWorld& World, const FVector& Start, const FVector& Velocity)
{
    static const auto TracerPath = TEXT("/Game/Prototype/Quality/Materials/M_Tracer.M_Tracer");
    auto* Material = LoadObject<UMaterialInterface>(nullptr, TracerPath, nullptr, LOAD_NoWarn);
    auto* Mesh = LoadObject<UStaticMesh>(nullptr, CubePath);
    if (!Material || !Mesh) return nullptr;
    auto* Trail = World.SpawnActor<AActor>();
    if (!Trail) return nullptr;
    auto* Shape = AddShape(*Trail, nullptr, Mesh, Material);
    Shape->SetMobility(EComponentMobility::Movable);
    Shape->SetCastShadow(false);
    MoveTracer(*Trail, Start, Velocity, 0.0);
    Trail->SetLifeSpan(1.0f);
    return Trail;
}

void ShowFlash(UWorld& World, const FVector& Position, float Intensity, float Radius)
{
    FActorSpawnParameters Params;
    if (auto* Flash = World.SpawnActor<APointLight>(Position, FRotator::ZeroRotator, Params))
    {
        auto* Light = Flash->FindComponentByClass<UPointLightComponent>();
        Light->SetMobility(EComponentMobility::Movable);
        Light->SetLightColor(FLinearColor(1.0f, 0.50f, 0.17f));
        Light->SetIntensity(Intensity);
        Light->SetAttenuationRadius(Radius);
        Light->SetCastShadows(false);
        Flash->SetLifeSpan(0.065f);
    }
}

void PlayBattleAudio(UWorld& World,const TCHAR* Name,const FVector& Point,float Volume=1.f,float Pitch=1.f)
{
    const FString Path=FString::Printf(TEXT("/Game/Prototype/Quality/Audio/%s.%s"),Name,Name);
    auto* Sound=LoadObject<USoundWave>(nullptr,*Path,nullptr,LOAD_NoWarn);if(!Sound)return;
    auto* Attenuation=NewObject<USoundAttenuation>(&World);
    Attenuation->Attenuation.bAttenuate=true;Attenuation->Attenuation.bSpatialize=true;
    Attenuation->Attenuation.AttenuationShapeExtents=FVector(1500);Attenuation->Attenuation.FalloffDistance=45000;
    UGameplayStatics::PlaySoundAtLocation(&World,Sound,Point,FRotator::ZeroRotator,Volume,Pitch,0,Attenuation);
}

bool TraceRoundStep(UWorld& World, const FCollisionQueryParams& Query, FVector& Position,
    FVector& Velocity, double Step, FHitResult& Hit)
{
    const FVector Next = Position + Velocity * Step - FVector(0, 0, Gravity * Step * Step * 0.5);
    const bool bHit = World.LineTraceSingleByChannel(Hit, Position, Next, ECC_Visibility, Query);
    Position = bHit ? Hit.ImpactPoint : Next;
    Velocity.Z -= Gravity * Step * (bHit ? Hit.Time : 1.0);
    return bHit;
}


bool GroundForDetail(UWorld& World, const FVector& Point, double& Height)
{
    FHitResult Hit;
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SFDetailGround),true);
    if (!World.LineTraceSingleByChannel(Hit,FVector(Point.X,Point.Y,20000),FVector(Point.X,Point.Y,-20000),GroundChannel,Query)) return false;
    Height=Hit.ImpactPoint.Z; return true;
}

double Cross2D(const FVector2D& O, const FVector2D& A, const FVector2D& B)
{
    return (A.X - O.X) * (B.Y - O.Y) - (A.Y - O.Y) * (B.X - O.X);
}

TArray<FVector2D> ConvexHull2D(TArray<FVector2D> Points)
{
    Points.Sort([](const FVector2D& A, const FVector2D& B)
    {
        return A.X == B.X ? A.Y < B.Y : A.X < B.X;
    });
    Points.SetNum(Algo::Unique(Points));
    if (Points.Num() < 3) return Points;
    TArray<FVector2D> Hull;
    Hull.Reserve(Points.Num() * 2);
    for (const FVector2D& Point : Points)
    {
        while (Hull.Num() >= 2 && Cross2D(Hull[Hull.Num()-2], Hull.Last(), Point) <= 0.0)
            Hull.Pop();
        Hull.Add(Point);
    }
    const int32 Lower = Hull.Num();
    for (int32 Index = Points.Num() - 2; Index >= 0; --Index)
    {
        const FVector2D& Point = Points[Index];
        while (Hull.Num() > Lower && Cross2D(Hull[Hull.Num()-2], Hull.Last(), Point) <= 0.0)
            Hull.Pop();
        Hull.Add(Point);
    }
    if (Hull.Num() > 1) Hull.Pop();
    return Hull;
}

double DistanceToSegment2D(const FVector& Point, const FVector& A, const FVector& B)
{
    const FVector AB(B.X-A.X, B.Y-A.Y, 0.0);
    const FVector AP(Point.X-A.X, Point.Y-A.Y, 0.0);
    const double Denom = AB.SizeSquared();
    const double T = Denom > 1.0 ? FMath::Clamp(FVector::DotProduct(AP, AB)/Denom, 0.0, 1.0) : 0.0;
    return FVector::Dist2D(Point, A + AB*T);
}

UHierarchicalInstancedStaticMeshComponent* MakeWebHISM(AActor& Owner, USceneComponent& Root,
    UStaticMesh* Mesh, UMaterialInterface* Material, bool bCollision, int32 CullStart, int32 CullEnd, bool bCastShadow = true)
{
    if (!Mesh) return nullptr;
    auto* Component = NewObject<UHierarchicalInstancedStaticMeshComponent>(&Owner);
    Owner.AddInstanceComponent(Component);
    Component->SetupAttachment(&Root);
    Component->SetMobility(EComponentMobility::Static);
    Component->SetStaticMesh(Mesh);
    if (Material) Component->SetMaterial(0, Material);
    Component->SetCollisionEnabled(bCollision ? ECollisionEnabled::QueryAndPhysics : ECollisionEnabled::NoCollision);
    Component->SetCollisionObjectType(ECC_WorldStatic);
    Component->SetCollisionResponseToAllChannels(ECR_Ignore);
    if (bCollision)
    {
        Component->SetCollisionResponseToChannel(ECC_Pawn, ECR_Block);
        Component->SetCollisionResponseToChannel(ECC_PhysicsBody, ECR_Block);
        Component->SetCollisionResponseToChannel(ECC_WorldDynamic, ECR_Block);
        Component->SetCollisionResponseToChannel(ECC_Visibility, ECR_Block);
    }
    Component->SetCanEverAffectNavigation(false);
    Component->SetCastShadow(bCastShadow);
    Component->SetCullDistances(CullStart, CullEnd);
    Component->RegisterComponent();
    return Component;
}

void AddRoadRibbon(AActor& Owner, USceneComponent& Root, const TArray<FVector>& ControlPoints,
    float Width, UMaterialInterface* Material)
{
    if (ControlPoints.Num() < 2 || !Material) return;
    UWorld& World = *Owner.GetWorld();
    double ApproxLength = 0.0;
    for (int32 I=1; I<ControlPoints.Num(); ++I)
        ApproxLength += FVector::Dist2D(ControlPoints[I-1], ControlPoints[I]);
    const int32 Samples = FMath::Clamp(FMath::CeilToInt(ApproxLength / 320.0), 8, 700);
    TArray<FVector> Vertices, Normals;
    TArray<FVector2D> UVs;
    TArray<int32> Indices;
    Vertices.Reserve((Samples+1)*2);
    Normals.Reserve((Samples+1)*2);
    UVs.Reserve((Samples+1)*2);
    Indices.Reserve(Samples*6);

    const auto PointAt = [&](double T)
    {
        const double Scaled = T * (ControlPoints.Num()-1);
        const int32 Segment = FMath::Min(FMath::FloorToInt(Scaled), ControlPoints.Num()-2);
        return FMath::Lerp(ControlPoints[Segment], ControlPoints[Segment+1], Scaled-Segment);
    };
    double Distance = 0.0;
    FVector Previous = PointAt(0.0);
    for (int32 I=0; I<=Samples; ++I)
    {
        const double T = double(I)/Samples;
        FVector Center = PointAt(T);
        FVector Ahead = PointAt(FMath::Min(1.0, T+0.003));
        FVector Behind = PointAt(FMath::Max(0.0, T-0.003));
        FVector Tangent = (Ahead-Behind).GetSafeNormal2D();
        if (Tangent.IsNearlyZero()) Tangent = FVector::ForwardVector;
        const FVector Lateral = FVector::CrossProduct(FVector::UpVector, Tangent).GetSafeNormal();
        double CenterGround = Center.Z;
        if (GroundForDetail(World, Center, CenterGround)) Center.Z = CenterGround + 2.0;
        if (I > 0) Distance += FVector::Dist2D(Previous, Center);
        Previous = Center;

        for (int32 Side=0; Side<2; ++Side)
        {
            FVector Edge = Center + Lateral * (Side == 0 ? -Width*0.5 : Width*0.5);
            double EdgeGround = Center.Z;
            if (GroundForDetail(World, Edge, EdgeGround)) Edge.Z = EdgeGround + 2.5;
            Vertices.Add(Edge);
            Normals.Add(FVector::UpVector);
            UVs.Emplace(double(Side), Distance / 420.0);
        }
        if (I > 0)
        {
            const int32 Base = I*2;
            Indices.Append({Base-2, Base, Base-1, Base-1, Base, Base+1});
        }
    }

    auto* Road = NewObject<UProceduralMeshComponent>(&Owner);
    Owner.AddInstanceComponent(Road);
    Road->SetupAttachment(&Root);
    Road->SetMobility(EComponentMobility::Static);
    Road->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Road->SetCanEverAffectNavigation(false);
    Road->SetCastShadow(false);
    Road->RegisterComponent();
    TArray<FVector2D> SlopeUV; SlopeUV.Init(FVector2D::ZeroVector,Vertices.Num());
    Road->CreateMeshSection_LinearColor(0,Vertices,Indices,Normals,UVs,SlopeUV,{},{},{},{},false,false);
    Road->SetMaterial(0, Material);
}

void AddWebBattlefieldDetails(AActor& Owner, USceneComponent& Root, const FString& MapId,
    const FVector& Spawn, const FVector& Enemy, double Boundary)
{
    UWorld& World = *Owner.GetWorld();
    const FVector Forward = (Enemy-Spawn).GetSafeNormal2D();
    const FVector Right = FVector::CrossProduct(FVector::UpVector, Forward).GetSafeNormal();
    const double Curve = MapId == TEXT("forest") ? 5200.0 : MapId == TEXT("village") ? 2600.0 : 950.0;
    TArray<FVector> MainRoad;
    for (int32 I=0; I<=6; ++I)
    {
        const double T = double(I)/6.0;
        FVector Point = FMath::Lerp(Spawn, Enemy, T) + Right * (FMath::Sin(T*UE_PI)*Curve);
        double Ground = Point.Z;
        if (GroundForDetail(World, Point, Ground)) Point.Z = Ground + 3.0;
        MainRoad.Add(Point);
    }
    UMaterialInterface* RoadMaterial = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_WebRoad.M_WebRoad"), nullptr, LOAD_NoWarn);
    AddRoadRibbon(Owner, Root, MainRoad, MapId == TEXT("desert") ? 560.0f : 620.0f, RoadMaterial);

    if (MapId != TEXT("desert"))
    {
        const FVector Mid = FMath::Lerp(Spawn, Enemy, 0.52);
        TArray<FVector> Branch = {Mid, Mid + Right*8500.0 + Forward*1800.0,
            Mid + Right*14500.0 + Forward*4200.0};
        AddRoadRibbon(Owner, Root, Branch, 390.0f, RoadMaterial);
    }

    UStaticMesh* Cylinder = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
    UStaticMesh* Sphere = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Sphere.Sphere"));
    UStaticMesh* Cone = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cone.Cone"));
    UStaticMesh* GrassMesh = GetBakedMesh(SteelFront::Grass);
    auto* Bark = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Bark_oak.M_Bark_oak"), nullptr, LOAD_NoWarn);
    auto* Leaves = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Leaves_oak.M_Leaves_oak"), nullptr, LOAD_NoWarn);
    auto* BirchLeaves = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Leaves_birch.M_Leaves_birch"), nullptr, LOAD_NoWarn);
    auto* BushLeaves = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Leaves_bush.M_Leaves_bush"), nullptr, LOAD_NoWarn);
    auto* RockMaterial = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_NormandyRock.M_NormandyRock"), nullptr, LOAD_NoWarn);
    auto* GrassMaterial = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_NormandyGrass.M_NormandyGrass"), nullptr, LOAD_NoWarn);

    auto* TreeTrunks = MakeWebHISM(Owner, Root, Cylinder, Bark, true, 18000, 28000);
    auto* BroadleafCanopies = MakeWebHISM(Owner, Root, Sphere, Leaves, false, 15000, 26000);
    auto* ConiferCanopies = MakeWebHISM(Owner, Root, Cone, BirchLeaves ? BirchLeaves : Leaves, false, 15000, 26000);
    auto* Bushes = MakeWebHISM(Owner, Root, Sphere, BushLeaves ? BushLeaves : Leaves, false, 9000, 15000);
    auto* Rocks = MakeWebHISM(Owner, Root, Sphere, RockMaterial, false, 7000, 11000);
    auto* Grass = MakeWebHISM(Owner, Root, GrassMesh, GrassMaterial, false, 4200, 6800, false);

    FRandomStream Rng(int32(FCrc::StrCrc32(*MapId)) ^ 0x5F3759DF);
    const int32 TreeTarget = MapId == TEXT("forest") ? 760 : MapId == TEXT("village") ? 430 : 0;
    const int32 BushTarget = MapId == TEXT("desert") ? 260 : MapId == TEXT("forest") ? 180 : 120;
    const int32 GrassTarget = MapId == TEXT("forest") ? 7200 : MapId == TEXT("village") ? 4800 : 900;
    const int32 RockTarget = MapId == TEXT("desert") ? 380 : MapId == TEXT("forest") ? 110 : 75;
    TArray<FTransform> TrunkInstances, BroadleafInstances, ConiferInstances, BushInstances, RockInstances, GrassInstances;
    TrunkInstances.Reserve(TreeTarget);
    BroadleafInstances.Reserve(TreeTarget/2);
    ConiferInstances.Reserve(TreeTarget/2);
    BushInstances.Reserve(BushTarget);
    RockInstances.Reserve(RockTarget);
    GrassInstances.Reserve(GrassTarget);

    const auto NearRoad = [&](const FVector& Point, double Margin)
    {
        for (int32 I=1; I<MainRoad.Num(); ++I)
            if (DistanceToSegment2D(Point, MainRoad[I-1], MainRoad[I]) < Margin) return true;
        return false;
    };
    const auto IsClear = [&](const FVector& Point, double MinBaseDistance)
    {
        if (FVector::DistSquared2D(Point, Spawn) < FMath::Square(MinBaseDistance) ||
            FVector::DistSquared2D(Point, Enemy) < FMath::Square(MinBaseDistance) ||
            NearRoad(Point, 3300.0)) return false;
        FHitResult Obstruction;
        const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontFoliagePlacement), true, nullptr);
        return !World.LineTraceSingleByChannel(Obstruction, Point + FVector(0,0,1500),
            Point + FVector(0,0,180), ECC_Visibility, Query);
    };

    for (int32 Attempt=0; Attempt<TreeTarget*8 && TrunkInstances.Num()<TreeTarget; ++Attempt)
    {
        FVector Point(Rng.FRandRange(-Boundary+2500,Boundary-2500),
            Rng.FRandRange(-Boundary+2500,Boundary-2500), 0.0);
        double Ground=0.0;
        if (!GroundForDetail(World, Point, Ground)) continue;
        Point.Z=Ground; if (!IsClear(Point,10500.0)) continue;
        const double Height=Rng.FRandRange(MapId==TEXT("forest")?820.0:650.0, MapId==TEXT("forest")?1420.0:1080.0);
        const double Radius=Rng.FRandRange(165.0,285.0);
        const double Yaw=Rng.FRandRange(0.0f,360.0f);
        TrunkInstances.Emplace(FRotator(0,Yaw,0), Point+FVector(0,0,Height*0.38), FVector(0.32,0.32,Height*0.76/100.0));
        if (Rng.FRand()<0.48)
            BroadleafInstances.Emplace(FRotator(0,Yaw,0), Point+FVector(0,0,Height*0.77), FVector(Radius/50.0,Radius*0.86/50.0,Height*0.27/50.0));
        else
            ConiferInstances.Emplace(FRotator(0,Yaw,0), Point+FVector(0,0,Height*0.61), FVector(Radius/50.0,Radius/50.0,Height*0.65/100.0));
    }

    for (int32 Attempt=0; Attempt<BushTarget*8 && BushInstances.Num()<BushTarget; ++Attempt)
    {
        FVector Point(Rng.FRandRange(-Boundary+1800,Boundary-1800),
            Rng.FRandRange(-Boundary+1800,Boundary-1800), 0.0);
        double Ground=0.0;
        if (!GroundForDetail(World, Point, Ground)) continue;
        Point.Z=Ground; if (!IsClear(Point,6000.0)) continue; Point.Z+=45.0;
        const double Radius=Rng.FRandRange(65.0,160.0);
        BushInstances.Emplace(FRotator(0,Rng.FRandRange(0.0f,360.0f),0),Point,
            FVector(Radius/50.0,Radius*0.78/50.0,Radius*0.58/50.0));
    }

    for (int32 Attempt=0; Attempt<GrassTarget*5 && GrassInstances.Num()<GrassTarget; ++Attempt)
    {
        FVector Point(Rng.FRandRange(-Boundary+1200,Boundary-1200),
            Rng.FRandRange(-Boundary+1200,Boundary-1200), 0.0);
        double Ground=0.0;
        if (NearRoad(Point, 1500.0) || !GroundForDetail(World, Point, Ground)) continue;
        if (FVector::DistSquared2D(Point,Spawn)<FMath::Square(4200.0) ||
            FVector::DistSquared2D(Point,Enemy)<FMath::Square(4200.0)) continue;
        Point.Z=Ground+1.0;
        const double Scale=Rng.FRandRange(0.35f,0.95f);
        GrassInstances.Emplace(FRotator(0,Rng.FRandRange(0.0f,360.0f),0),Point,
            FVector(Scale,Scale,Scale));
    }

    for (int32 Attempt=0; Attempt<RockTarget*5 && RockInstances.Num()<RockTarget; ++Attempt)
    {
        FVector Point(Rng.FRandRange(-Boundary+1500,Boundary-1500),
            Rng.FRandRange(-Boundary+1500,Boundary-1500), 0.0);
        double Ground=0.0;
        if (NearRoad(Point, 1800.0) || !GroundForDetail(World, Point, Ground)) continue;
        Point.Z=Ground+Rng.FRandRange(25.0f,70.0f);
        const double Scale=Rng.FRandRange(0.28f,1.05f);
        RockInstances.Emplace(FRotator(Rng.FRandRange(-12.0f,12.0f),Rng.FRandRange(0.0f,360.0f),Rng.FRandRange(-12.0f,12.0f)),
            Point,FVector(Scale*1.25,Scale,Scale*0.7));
    }

    if (TreeTrunks) TreeTrunks->AddInstances(TrunkInstances,false);
    if (BroadleafCanopies) BroadleafCanopies->AddInstances(BroadleafInstances,false);
    if (ConiferCanopies) ConiferCanopies->AddInstances(ConiferInstances,false);
    if (Bushes) Bushes->AddInstances(BushInstances,false);
    if (Rocks) Rocks->AddInstances(RockInstances,false);
    if (Grass) Grass->AddInstances(GrassInstances,false);
    UE_LOG(LogTemp, Display, TEXT("Web battlefield detail %s: %d trees, %d bushes, %d grass patches, %d rocks"),
        *MapId, TrunkInstances.Num(), BushInstances.Num(), GrassInstances.Num(), RockInstances.Num());
}

void SpawnDebrisPieces(UWorld& World, const FVector& Origin, const FVector& Direction,
    const FVector& Normal, bool bExplosive)
{
    UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, CubePath);
    UMaterialInterface* Material = LoadObject<UMaterialInterface>(nullptr,
        TEXT("/Game/Prototype/Quality/Materials/M_Structure_wood.M_Structure_wood"), nullptr, LOAD_NoWarn);
    if (!Cube) return;
    FRandomStream Rng(FMath::Rand());
    const int32 Count = bExplosive ? 7 : 4;
    for (int32 I=0; I<Count; ++I)
    {
        AActor* Debris = World.SpawnActor<AActor>(Origin + FVector(Rng.FRandRange(-35.0f,35.0f),
            Rng.FRandRange(-35.0f,35.0f), Rng.FRandRange(8.0f,48.0f)));
        if (!Debris) continue;
        auto* Shape = NewObject<UStaticMeshComponent>(Debris, TEXT("BuildingDebris"));
        Debris->AddInstanceComponent(Shape);
        Debris->SetRootComponent(Shape);
        Shape->SetStaticMesh(Cube);
        Shape->SetMobility(EComponentMobility::Movable);
        Shape->SetCollisionObjectType(ECC_PhysicsBody);
        Shape->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
        Shape->SetCollisionResponseToAllChannels(ECR_Ignore);
        Shape->SetCollisionResponseToChannel(ECC_WorldStatic,ECR_Block);
        Shape->SetCollisionResponseToChannel(ECC_PhysicsBody,ECR_Block);
        Shape->SetCollisionResponseToChannel(ECC_WorldDynamic,ECR_Block);
        Shape->SetMassOverrideInKg(NAME_None,Rng.FRandRange(5.0f,24.0f),true);
        Shape->SetLinearDamping(0.25f);
        Shape->SetAngularDamping(0.55f);
        const double Scale=Rng.FRandRange(0.18f,0.52f);
        Shape->SetRelativeScale3D(FVector(Scale*Rng.FRandRange(0.8f,1.6f),Scale,Scale*Rng.FRandRange(0.5f,1.3f)));
        if (Material) Shape->SetMaterial(0,Material);
        Shape->RegisterComponent();
        Shape->SetSimulatePhysics(true);
        const FVector Impulse=(Direction.GetSafeNormal()*Rng.FRandRange(16000.0f,42000.0f)+
            Normal.GetSafeNormal()*Rng.FRandRange(22000.0f,52000.0f));
        Shape->AddImpulseAtLocation(Impulse,Origin);
        Debris->SetLifeSpan(9.0f);
    }
}

}

ASteelFrontTank::ASteelFrontTank()
{
    PrimaryActorTick.bCanEverTick = true;
    Collision = CreateDefaultSubobject<UBoxComponent>(TEXT("HullCollision"));
    SetRootComponent(Collision);
    Collision->SetBoxExtent(FVector(309, 148, 70));
    Collision->SetCollisionProfileName(TEXT("Pawn"));

    Hull = CreateDefaultSubobject<USceneComponent>(TEXT("Hull"));
    Hull->SetupAttachment(Collision);
    Hull->SetRelativeLocation(FVector(0, 0, -RideHeight));
    Turret = CreateDefaultSubobject<USceneComponent>(TEXT("Turret"));
    Turret->SetupAttachment(Hull);
    TurretHitbox=CreateDefaultSubobject<UBoxComponent>(TEXT("TurretHitbox"));TurretHitbox->SetupAttachment(Turret);TurretHitbox->SetCollisionEnabled(ECollisionEnabled::NoCollision);TurretHitbox->SetCollisionResponseToAllChannels(ECR_Ignore);TurretHitbox->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);
    Gun = CreateDefaultSubobject<USceneComponent>(TEXT("Gun"));
    Gun->SetupAttachment(Turret);
    Muzzle = CreateDefaultSubobject<USceneComponent>(TEXT("Muzzle"));
    Muzzle->SetupAttachment(Gun);

    Arm = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraArm"));
    Arm->SetupAttachment(Collision);
    Arm->TargetArmLength = 1050;
    Arm->SetRelativeLocation(FVector(0, 0, 210));
    Arm->bUsePawnControlRotation = true;
    Arm->ProbeSize = 26;
    Arm->bEnableCameraLag = true;
    Arm->CameraLagSpeed = 11;
    Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
    Camera->SetupAttachment(Arm, USpringArmComponent::SocketName);
    Camera->SetFieldOfView(68);
}

void ASteelFrontTank::SetupPlayerInputComponent(UInputComponent* Input)
{
    Super::SetupPlayerInputComponent(Input);
    Input->BindAxis(TEXT("Drive"), this, &ASteelFrontTank::SetThrottle);
    Input->BindAxis(TEXT("Steer"), this, &ASteelFrontTank::SetSteer);
    Input->BindAxis(TEXT("LookYaw"), this, &ASteelFrontTank::LookYaw);
    Input->BindAxis(TEXT("LookPitch"), this, &ASteelFrontTank::LookPitch);
    Input->BindAction(TEXT("Fire"), IE_Pressed, this, &ASteelFrontTank::Fire);
    Input->BindAction(TEXT("SelectAP"), IE_Pressed, this, &ASteelFrontTank::SelectAP);
    Input->BindAction(TEXT("SelectHE"), IE_Pressed, this, &ASteelFrontTank::SelectHE);
    Input->BindAction(TEXT("SelectThird"), IE_Pressed, this, &ASteelFrontTank::SelectThird);
    Input->BindAction(TEXT("RepairKit"), IE_Pressed, this, &ASteelFrontTank::RepairKit);
    Input->BindAction(TEXT("Scope"), IE_Pressed, this, &ASteelFrontTank::ToggleScope);
    Input->BindAction(TEXT("ReleaseMouse"), IE_Pressed, this, &ASteelFrontTank::ReleaseMouse);
    Input->BindAction(TEXT("StartPractice"), IE_Pressed, this, &ASteelFrontTank::StartPractice);
    Input->BindAction(TEXT("ResetTargets"), IE_Pressed, this, &ASteelFrontTank::ResetTargets);
    Input->BindAction(TEXT("Brake"), IE_Pressed, this, &ASteelFrontTank::PressBrake);
    Input->BindAction(TEXT("Brake"), IE_Released, this, &ASteelFrontTank::ReleaseBrake);
}

void ASteelFrontTank::LookYaw(float Value)
{
    auto* Player = Cast<APlayerController>(GetController());
    if (!Player || Player->bShowMouseCursor || !bStarted || Value == 0) return;
    FRotator Look = Player->GetControlRotation();
    Look.Yaw += Value * (bScoped ? 0.12 : 0.38);
    Player->SetControlRotation(Look);
}

void ASteelFrontTank::LookPitch(float Value)
{
    auto* Player = Cast<APlayerController>(GetController());
    if (!Player || Player->bShowMouseCursor || !bStarted || Value == 0) return;
    FRotator Look = Player->GetControlRotation();
    Look.Pitch = FMath::Clamp(FRotator::NormalizeAxis(Look.Pitch) + Value * (bScoped ? 0.12 : 0.38), -49.0, 32.0);
    Player->SetControlRotation(Look);
}

void ASteelFrontTank::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    const auto* Player = Cast<APlayerController>(GetController());
    if ((!Player && !bBot) || (!bStarted && !bBot) || DeltaSeconds <= 0) return;
    const double Step = FMath::Min(double(DeltaSeconds), 0.05);
    if (!IsAlive()) { if (bChaosPhysicsEnabled) { Throttle=Steer=0; UpdateChaosDrive(Step); } UpdateRounds(Step); return; }
    if (bBattle) { auto* Mode=GetWorld()->GetAuthGameMode<ASteelFrontMode>(); if (!Mode || !Mode->IsMatchActive()) { if (bChaosPhysicsEnabled) { Throttle=Steer=0; UpdateChaosDrive(Step); } return; } }
    RepairCooldown=FMath::Max(0.0,RepairCooldown-Step);
    if (Player && Player->bShowMouseCursor) { if (bChaosPhysicsEnabled) { Throttle=Steer=0; UpdateChaosDrive(Step); } UpdateRounds(Step); return; }
    if (bBot) UpdateBot(Step);
    if (!bChaosPhysicsEnabled && SuspensionIndices.Num()>=4 && !FParse::Param(FCommandLine::Get(), TEXT("SFLegacyDrive"))) SetupChaosSuspension();
    const FVector Start = bChaosPhysicsEnabled ? PreviousPhysicsLocation : GetActorLocation();
    const double Heading = bChaosPhysicsEnabled ? PreviousPhysicsYaw : GetActorRotation().Yaw;
    const int32 Substeps = FMath::Max(1, FMath::CeilToInt(Step * (bBot ? 40.0 : 120.0)));
    if (bChaosPhysicsEnabled) UpdateChaosDrive(Step);
    else for (int32 Index = 0; Index < Substeps; ++Index) Drive(Step / Substeps);
    PreviousPhysicsLocation = GetActorLocation();
    PreviousPhysicsYaw = GetActorRotation().Yaw;
    UpdateRounds(Step);
    const double Travel = FVector::DotProduct(GetActorLocation() - Start, GetActorForwardVector());
    const double HalfSpan = RunningGear.HalfSpan > 0.0 ? RunningGear.HalfSpan : (bWebStats ? Spec.Width * 0.40 : 0.0);
    const double TurnArc = FMath::DegreesToRadians(FMath::FindDeltaAngleDegrees(Heading, GetActorRotation().Yaw)) * HalfSpan;
    if (WebWheelPivots.Num() > 0) UpdateWebRunningGear(Travel, TurnArc, Step);
    else if (FMath::Abs(Travel) + FMath::Abs(TurnArc) > 0.001) UpdateRunningGear(Travel, TurnArc);
    UpdateTrackRuts(Travel);
    // UV1.x identifies the left/right half of the source hull. The existing
    // heuristic track mask remains, but each side follows its own signed travel.
    if (!Spec.bWheeled && (WebHullMaterial || WebTrackMaterial) && FMath::Abs(Travel)+FMath::Abs(TurnArc)>0.001)
    {
        for (int32 Side=0; Side<2; ++Side)
        {
            double Phase=FMath::Fmod(TrackTravel[Side]*0.001,1.0);
            if (Phase<0.0) Phase+=1.0;
            const FName Param=Side==0?FName(TEXT("TrackScrollLeft")):FName(TEXT("TrackScrollRight"));
            if (WebHullMaterial) WebHullMaterial->SetScalarParameterValue(Param,float(Phase));
            if (WebTrackMaterial) WebTrackMaterial->SetScalarParameterValue(Param,float(Phase));
        }
    }
    if (WebHullMaterial || WebWheelMaterial)
    {
        const double MotionBlend = FMath::Clamp(FMath::Abs(Speed) / FMath::Max(1.0, Spec.Forward), 0.0, 1.0);
        SurfaceDust = FMath::Clamp(SurfaceDust + Step * (MotionBlend * 0.018 - 0.0012), 0.0, 0.35);
        SurfaceUpdateTimer -= Step;
        if (SurfaceUpdateTimer <= 0.0)
        {
            SurfaceUpdateTimer = 0.10;
            const float Dust = float(SurfaceDust);
            UMaterialInstanceDynamic* Materials[] = {WebHullMaterial.Get(), WebTurretMaterial.Get(), WebGunMaterial.Get(), WebWheelMaterial.Get()};
            for (UMaterialInstanceDynamic* Material : Materials)
                if (Material) Material->SetScalarParameterValue(TEXT("DustAmount"), Dust);
        }
    }
    Dispersion = FMath::FInterpConstantTo(Dispersion, FMath::Abs(Speed)<1 && FMath::Abs(Steer)<.01 ? 0.0 : 1.0, Step, 1.0 / (bWebStats?Spec.Aim:1.25));
    Reload = FMath::Max(0.0, Reload - Step);
    Recoil *= FMath::Exp(-13.0 * Step);
    CameraKick *= FMath::Exp(-10.5 * Step);
    CameraRollKick *= FMath::Exp(-11.0 * Step);
    const double MotionBlend = FMath::Clamp(FMath::Abs(Speed) / 1160.0, 0.0, 1.0);
    const double CameraBob = !bScoped && MotionBlend > 0.025
        ? FMath::Sin(GetWorld()->GetTimeSeconds() * 7.2) * MotionBlend * 0.72 : 0.0;
    if (!bBot)
    {
        Camera->SetRelativeLocation(FVector(0, 0, CameraBob));
        Camera->SetRelativeRotation(FRotator(CameraKick, 0, CameraRollKick));
        UpdateAim(Step);
    }
    else Gun->SetRelativeLocation(GunMount-Gun->GetRelativeRotation().Vector()*Recoil);
    if (!bBot) UpdateTrackDust(Step);
    if (!bBot && FMath::Abs(Speed)>80) { EngineSoundTimer-=Step; if(EngineSoundTimer<=0) { PlayBattleAudio(*GetWorld(),TEXT("Engine"),GetActorLocation(),0.22f,float(0.82+FMath::Min(0.7,FMath::Abs(Speed)/1800.0))); EngineSoundTimer=1.15; } }
}

bool ASteelFrontTank::SetupRunningGear(const SteelFront::FRunningGear& Gear)
{
    RunningGear = Gear;
    RoadWheels = AddInstances(*this, Hull, SteelFront::RoadWheel, false);
    Sprockets = AddInstances(*this, Hull, SteelFront::Sprocket, false);
    TrackLinks = AddInstances(*this, Hull, SteelFront::TrackLink, false);
    if (!RoadWheels || !Sprockets || !TrackLinks) return false;
    WheelOffsets.Init(0.0,Gear.Wheels.Num());
    GearTransforms.Init(FTransform::Identity, Gear.Wheels.Num());
    RoadWheels->AddInstances(GearTransforms, false);
    GearTransforms.Init(FTransform::Identity, Gear.Sprockets.Num());
    Sprockets->AddInstances(GearTransforms, false);
    GearTransforms.Init(FTransform::Identity, Gear.LinksPerTrack * 2);
    TrackLinks->AddInstances(GearTransforms, false);
    UpdateRunningGear(0, 0);
    return true;
}

bool ASteelFrontTank::SetupWebRunningGear(const TArray<SteelFront::FWebWheel>& Wheels, UMaterialInterface* Material, bool bTrackedVehicle)
{
    WebWheelPivots.Reset(); WebWheelBaseLocations.Reset(); WebWheelRadii.Reset(); WebWheelSides.Reset();
    WebWheelOffsets.Reset(); WebWheelVelocities.Reset(); WebWheelTargetOffsets.Reset();
    WebTrackPathOffsets.Reset();
    WebLinksPerSide[0] = WebLinksPerSide[1] = 0;
    bWebTrackDetail = false;
    if (Wheels.IsEmpty()) return false;
    if (Material)
    {
        WebWheelMaterial = UMaterialInstanceDynamic::Create(Material, this);
        if (WebWheelMaterial)
        {
            WebWheelMaterial->SetScalarParameterValue(TEXT("TrackScrollLeft"), 0.0f);
            WebWheelMaterial->SetScalarParameterValue(TEXT("DustAmount"), 0.0f);
        }
    }
    for (const SteelFront::FWebWheel& Wheel : Wheels)
    {
        if (Wheel.Mesh.I.IsEmpty() || Wheel.Radius < 12.f || Wheel.Radius > 62.f) continue;
        auto* Pivot = NewObject<USceneComponent>(this);
        AddInstanceComponent(Pivot);
        Pivot->SetupAttachment(Hull);
        Pivot->SetMobility(EComponentMobility::Movable);
        Pivot->SetRelativeLocation(Wheel.Center);
        Pivot->RegisterComponent();
        auto* Mesh = SteelFront::CreateWebPart(*this, Pivot, Wheel.Mesh);
        if (!Mesh)
        {
            Pivot->DestroyComponent();
            continue;
        }
        Mesh->SetCastShadow(true);
        if (WebWheelMaterial) Mesh->SetMaterial(0, WebWheelMaterial);
        WebWheelPivots.Add(Pivot);
        WebWheelBaseLocations.Add(Wheel.Center);
        WebWheelRadii.Add(Wheel.Radius);
        WebWheelSides.Add(Wheel.Side);
        WebWheelOffsets.Add(0.0);
        WebWheelVelocities.Add(0.0);
        WebWheelTargetOffsets.Add(0.0);
    }
    WebWheelTraceTimer = 0.0;
    if (bTrackedVehicle && WebWheelPivots.Num() >= 4)
    {
        UStaticMesh* Shoe = GetBakedMesh(SteelFront::TrackLink);
        if (Shoe)
        {
            WebTrackLinks = NewObject<UInstancedStaticMeshComponent>(this);
            AddInstanceComponent(WebTrackLinks);
            WebTrackLinks->SetupAttachment(Hull);
            WebTrackLinks->SetMobility(EComponentMobility::Movable);
            WebTrackLinks->SetStaticMesh(Shoe);
            WebTrackLinks->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            WebTrackLinks->SetCanEverAffectNavigation(false);
            WebTrackLinks->RegisterComponent();
        }
    }
    return WebWheelPivots.Num() == Wheels.Num();
}

void ASteelFrontTank::UpdateWebRunningGear(double Travel, double TurnArc, double Step)
{
    if (WebWheelPivots.IsEmpty()) return;
    TrackTravel[0] += Travel + TurnArc;
    TrackTravel[1] += Travel - TurnArc;

    // Only the lowest wheels on each side carry the suspension visually.
    // Raised idlers/rollers spin without independently following the ground.
    double Lowest[2] = { 1.0e9, 1.0e9 };
    for (int32 I=0; I<WebWheelRadii.Num(); ++I)
    {
        const int32 Side=FMath::Clamp(WebWheelSides[I],0,1);
        Lowest[Side]=FMath::Min(Lowest[Side], WebWheelBaseLocations[I].Z-WebWheelRadii[I]);
    }
    WebWheelTraceTimer -= Step;
    if (!bChaosPhysicsEnabled && WebWheelTraceTimer <= 0.0)
    {
        const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontWheelSuspension), true, this);
        for (int32 Index = 0; Index < WebWheelPivots.Num(); ++Index)
        {
            if (!WebWheelPivots[Index] || !WebWheelRadii.IsValidIndex(Index) || !WebWheelBaseLocations.IsValidIndex(Index)) continue;
            const double Radius = WebWheelRadii[Index];
            const FVector LocalCenter = WebWheelBaseLocations[Index];
            const FVector WorldCenter = Hull->GetComponentTransform().TransformPosition(LocalCenter);
            FHitResult Hit;
            const FVector TraceStart = WorldCenter + FVector(0, 0, Radius * 0.75 + 16.0);
            const FVector TraceEnd = WorldCenter - FVector(0, 0, Radius * 1.65 + 24.0);
            double Target = 0.0;
            const int32 Side=FMath::Clamp(WebWheelSides[Index],0,1);
            const double Bottom=LocalCenter.Z-Radius;
            if (!bAirborne && Bottom-Lowest[Side] < 14.0 && GetWorld()->LineTraceSingleByChannel(Hit, TraceStart, TraceEnd, GroundChannel, Query))
            {
                const double MaxTravel = FMath::Min(18.0, Radius * 0.22);
                // Preserve the source model's nominal wheel clearance on flat ground.
                const double NormalZ=FMath::Max(0.5,Hull->GetUpVector().Z);
                Target = FMath::Clamp((Hit.ImpactPoint.Z + Radius - WorldCenter.Z + Lowest[Side])/NormalZ, -MaxTravel, MaxTravel);
            }
            WebWheelTargetOffsets[Index] = Target;
        }
        WebWheelTraceTimer = bBot ? 0.15 : 0.055;
    }

    double FrontThreshold=0.0;
    if (Spec.bWheeled)
    {
        double MinX=TNumericLimits<double>::Max(), MaxX=-TNumericLimits<double>::Max();
        for (const FVector& Location:WebWheelBaseLocations) { MinX=FMath::Min(MinX,Location.X); MaxX=FMath::Max(MaxX,Location.X); }
        FrontThreshold=MinX+(MaxX-MinX)*0.52;
    }
    for (int32 Index = 0; Index < WebWheelPivots.Num(); ++Index)
    {
        USceneComponent* Pivot = WebWheelPivots[Index];
        if (!Pivot || !WebWheelRadii.IsValidIndex(Index) || !WebWheelSides.IsValidIndex(Index)) continue;
        const double Radius = WebWheelRadii[Index];
        const double MaxTravel = bChaosPhysicsEnabled ? FMath::Min(28.0,Radius*0.55) : FMath::Min(18.0, Radius * 0.22);
        const double Offset = WebWheelOffsets[Index];
        const double Velocity = WebWheelVelocities[Index];
        const double Error = WebWheelTargetOffsets[Index] - Offset;
        // Critically damped spring approximation: independently follows each sampled wheel contact.
        const double Acceleration = Error * 150.0 - Velocity * 24.0;
        WebWheelVelocities[Index] = Velocity + Acceleration * Step;
        WebWheelOffsets[Index] = FMath::Clamp(Offset + WebWheelVelocities[Index] * Step, -MaxTravel, MaxTravel);
        if (FMath::Abs(WebWheelOffsets[Index]) >= MaxTravel - 0.01) WebWheelVelocities[Index] *= 0.25;
        if (WebWheelBaseLocations.IsValidIndex(Index))
            Pivot->SetRelativeLocation(WebWheelBaseLocations[Index] + FVector(0, 0, WebWheelOffsets[Index]));
        const int32 Side = FMath::Clamp(WebWheelSides[Index], 0, 1);
        const double Angle = FMath::Fmod(TrackTravel[Side] / FMath::Max(1.0, Radius), UE_DOUBLE_PI * 2);
        double SteeringYaw = 0.0;
        if (Spec.bWheeled)
        {
            if (WebWheelBaseLocations[Index].X >= FrontThreshold)
                SteeringYaw = Steer * (Speed < -10.0 ? -1.0 : 1.0) * 24.0;
        }
        const FQuat Spin(FVector::RightVector, Angle);
        const FQuat Steering(FVector::UpVector, FMath::DegreesToRadians(SteeringYaw));
        Pivot->SetRelativeRotation(Steering * Spin);
    }
    UpdateWebTrackLinks();
}

// Rebuild the closed envelope only when the suspension changes its shape.
void ASteelFrontTank::RebuildWebTrackPaths()
{
    static const TArray<FVector2D> Circle = []
    {
        TArray<FVector2D> Directions;
        Directions.Reserve(20);
        for (int32 I = 0; I < 20; ++I)
        {
            const double Angle = 2.0 * UE_DOUBLE_PI * I / 20.0;
            Directions.Emplace(FMath::Cos(Angle), FMath::Sin(Angle));
        }
        return Directions;
    }();
    WebTrackPathOffsets = WebWheelOffsets;
    for (int32 Side = 0; Side < 2; ++Side)
    {
        auto& Loop = WebTrackLoops[Side];
        auto& Arc = WebTrackArc[Side];
        Loop.Reset();
        Arc.Reset();
        TArray<FVector2D> Samples;
        Samples.Reserve(WebWheelBaseLocations.Num() * Circle.Num());
        double Lateral = 0.0;
        int32 Count = 0;
        for (int32 I = 0; I < WebWheelBaseLocations.Num(); ++I)
        {
            if (WebWheelSides[I] != Side) continue;
            const FVector P = WebWheelBaseLocations[I] + FVector(0, 0, WebWheelOffsets[I]);
            Lateral += P.Y;
            ++Count;
            const double Radius = WebWheelRadii[I] + 3.0;
            for (const FVector2D& Direction : Circle)
                Samples.Emplace(P.X + Radius * Direction.X, P.Z + Radius * Direction.Y);
        }
        if (!Count) continue;
        WebTrackLateral[Side] = Lateral / Count;
        Loop = ConvexHull2D(MoveTemp(Samples));
        if (Loop.Num() < 3) continue;
        // Orient the lower run towards +X, so forward chassis travel subtracts phase.
        if (Loop[1].X < Loop[0].X) Algo::Reverse(Loop);
        Arc.Reserve(Loop.Num() + 1);
        Arc.Add(0.0);
        for (int32 I = 0; I < Loop.Num(); ++I)
            Arc.Add(Arc.Last() + FVector2D::Distance(Loop[I], Loop[(I + 1) % Loop.Num()]));
        if (Arc.Last() >= 100.0 && !WebLinksPerSide[Side])
            WebLinksPerSide[Side] = FMath::Clamp(FMath::RoundToInt(Arc.Last() / WebTrackLinkPitch), 24, 180);
    }
}

void ASteelFrontTank::UpdateWebTrackLinks()
{
    if (!WebTrackLinks || !WebTrackLinks->GetStaticMesh()) return;
    using namespace SteelFront::TrackRender;
    const APlayerController* PC = GetWorld()->GetFirstPlayerController();
    const APlayerCameraManager* View = PC ? PC->PlayerCameraManager.Get() : nullptr;
    bool bDetailed = true;
    if (bBot && WebTrackBelt && View)
    {
        const double HalfFov = FMath::DegreesToRadians(FMath::Clamp(double(View->GetFOVAngle()), 8.0, 120.0) * 0.5);
        const double Zoom = FMath::Clamp(FMath::Tan(FMath::DegreesToRadians(34.0)) / FMath::Tan(HalfFov), 1.0, 3.0);
        bDetailed = UseLinks(FVector::DistSquared(GetActorLocation(), View->GetCameraLocation()), Zoom, bWebTrackDetail);
    }
    const bool bShowLinks = bDetailed && !bScoped;
    const bool bEnteredDetail = bShowLinks && !bWebTrackDetail;
    bWebTrackDetail = bShowLinks;
    const auto ShowBelt = [&](bool bShow)
    {
        if (WebTrackBelt && WebTrackBelt->IsVisible() != bShow) WebTrackBelt->SetVisibility(bShow);
    };
    if (!bShowLinks)
    {
        if (WebTrackLinks->IsVisible()) WebTrackLinks->SetVisibility(false);
        ShowBelt(!bScoped);
        return;
    }

    bool bRebuild = WebTrackPathOffsets.Num() != WebWheelOffsets.Num();
    for (int32 I = 0; !bRebuild && I < WebWheelOffsets.Num(); ++I)
        bRebuild = NeedsUpdate(WebWheelOffsets[I], WebTrackPathOffsets[I], SuspensionTolerance);
    if (!bEnteredDetail && !bRebuild && !NeedsUpdate(TrackTravel[0], WebTrackLastTravel[0], PhaseTolerance)
        && !NeedsUpdate(TrackTravel[1], WebTrackLastTravel[1], PhaseTolerance)) return;
    if (bRebuild) RebuildWebTrackPaths();

    const FVector ShoeSize = WebTrackLinks->GetStaticMesh()->GetBounds().BoxExtent * 2.0;
    WebTrackTransforms.Reset(WebLinksPerSide[0] + WebLinksPerSide[1]);
    for (int32 Side = 0; Side < 2; ++Side)
    {
        const auto& Path = WebTrackLoops[Side];
        const auto& Arc = WebTrackArc[Side];
        if (Arc.IsEmpty() || Arc.Last() < 100.0 || !WebLinksPerSide[Side]) continue;
        const double Length = Arc.Last(), Pitch = Length / WebLinksPerSide[Side];
        const FVector Scale(Pitch / FMath::Max(1.0, ShoeSize.X), WebTrackWidth / FMath::Max(1.0, ShoeSize.Y),
            7.0 / FMath::Max(1.0, ShoeSize.Z));
        int32 Segment = 0;
        double PreviousDistance = 0.0;
        for (int32 I = 0; I < WebLinksPerSide[Side]; ++I)
        {
            const double Distance = WrappedDistance(I * Pitch - TrackTravel[Side], Length);
            if (Distance < PreviousDistance) Segment = 0;
            while (Segment + 1 < Path.Num() && Arc[Segment + 1] < Distance) ++Segment;
            PreviousDistance = Distance;
            const FVector2D A = Path[Segment], B = Path[(Segment + 1) % Path.Num()];
            const double Fraction = (Distance - Arc[Segment]) / FMath::Max(0.001, Arc[Segment + 1] - Arc[Segment]);
            const FVector2D P = FMath::Lerp(A, B, Fraction);
            const double Angle = FMath::RadiansToDegrees(FMath::Atan2(B.Y - A.Y, B.X - A.X));
            WebTrackTransforms.Emplace(FRotator(Angle, 0, 0), FVector(P.X, WebTrackLateral[Side], P.Y), Scale);
        }
    }
    WebTrackLastTravel[0] = TrackTravel[0];
    WebTrackLastTravel[1] = TrackTravel[1];
    const bool bHaveLinks = !WebTrackTransforms.IsEmpty();
    if (WebTrackLinks->IsVisible() != bHaveLinks) WebTrackLinks->SetVisibility(bHaveLinks);
    ShowBelt(!bHaveLinks);
    if (!bHaveLinks) return;
    if (WebTrackLinks->GetInstanceCount() != WebTrackTransforms.Num())
    {
        WebTrackLinks->ClearInstances();
        WebTrackLinks->AddInstances(WebTrackTransforms, false);
    }
    else WebTrackLinks->BatchUpdateInstancesTransforms(0, WebTrackTransforms, false, true, true);
}

void ASteelFrontTank::SetupChaosSuspension()
{
    if (SuspensionIndices.Num()<4) return;
    Collision->SetCollisionObjectType(ECC_PhysicsBody);
    Collision->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
    Collision->SetCollisionResponseToChannel(ECC_WorldStatic,ECR_Block);
    Collision->SetCollisionResponseToChannel(ECC_PhysicsBody,ECR_Block);
    Collision->SetCollisionResponseToChannel(ECC_Pawn,ECR_Block);
    // Keep the collision hull above the wheel contact plane at nominal ride height.
    FVector Extent=Collision->GetUnscaledBoxExtent();
    Extent.Z=FMath::Min(Extent.Z,52.0); Collision->SetBoxExtent(Extent);
    Collision->SetSimulatePhysics(true);
    Collision->SetMassOverrideInKg(NAME_None,float(Spec.MassKg),true);
    Collision->SetLinearDamping(0.08f); Collision->SetAngularDamping(1.4f);
    Hull->SetRelativeRotation(FRotator::ZeroRotator);
    PreviousPhysicsLocation=GetActorLocation(); PreviousPhysicsYaw=GetActorRotation().Yaw;
    bChaosPhysicsEnabled=Collision->IsSimulatingPhysics();
}

void ASteelFrontTank::UpdateChaosDrive(double Step)
{
    if (!Collision->IsSimulatingPhysics() || SuspensionIndices.IsEmpty()) return;
    const double Mass=FMath::Max(1000.0,Spec.MassKg), SupportedMass=Mass/SuspensionIndices.Num();
    const double K=SupportedMass*Gravity/10.0, D=2.0*FMath::Sqrt(K*SupportedMass)*0.75;
    const FVector Forward=GetActorForwardVector(), Right=GetActorRightVector(), Up=GetActorUpVector();
    Speed=FVector::DotProduct(Collision->GetPhysicsLinearVelocity(),Forward);
    const bool bStop=bBraking || (FMath::Abs(Throttle)<0.01 && FMath::Abs(Steer)<0.01);
    AutoBrake=bStop?1.0:0.0;
    const double DriveSpeed=(Throttle>=0?Spec.Forward:Spec.Reverse)*Throttle*(bEngineDamaged?.45:1.0)*(bTrackDamaged?.20:1.0);
    const double SteerSpeed=FMath::DegreesToRadians(Spec.Traverse)*Spec.Width*0.40*Steer*(bTrackDamaged?.25:1.0);
    const double Power=Spec.PowerHP*745.7*10000.0; // watts to kg cm²/s³
    int32 Contacts=0;
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SFChaosSuspension),true,this);
    for (int32 I:SuspensionIndices)
    {
        const double Radius=WebWheelRadii[I];
        const FVector Center=Hull->GetComponentTransform().TransformPosition(WebWheelBaseLocations[I]);
        const double MaxTravel=FMath::Min(28.0,Radius*0.55);
        FHitResult Hit;
        if (!GetWorld()->LineTraceSingleByChannel(Hit,Center+Up*MaxTravel,Center-Up*(Radius+MaxTravel),GroundChannel,Query))
        { WebWheelTargetOffsets[I]=-MaxTravel; continue; }
        const double Compression=FVector::DotProduct(Hit.ImpactPoint-Center,Up)+Radius;
        WebWheelTargetOffsets[I]=FMath::Clamp(Compression,-MaxTravel,MaxTravel);
        const FVector Velocity=Collision->GetPhysicsLinearVelocityAtPoint(Center);
        const double Load=FMath::Clamp(SupportedMass*Gravity+K*Compression-D*FVector::DotProduct(Velocity,Up),0.0,SupportedMass*Gravity*4.0);
        if(Load<=0.0) continue;
        ++Contacts;
        const FVector Normal=Hit.ImpactNormal.GetSafeNormal();
        const FVector Fwd=FVector::VectorPlaneProject(Forward,Normal).GetSafeNormal();
        const FVector Lat=FVector::VectorPlaneProject(Right,Normal).GetSafeNormal();
        const double V=FVector::DotProduct(Velocity,Fwd);
        const double Target=bStop?0.0:DriveSpeed+(WebWheelSides[I]==0?SteerSpeed:-SteerSpeed);
        const double MaxDrive=FMath::Min(Load*0.8,Power/(SuspensionIndices.Num()*FMath::Max(160.0,FMath::Abs(V))));
        const double Long=FMath::Clamp((Target-V)*SupportedMass*(bStop?4.5:2.5),-MaxDrive,MaxDrive);
        const double Lateral=FMath::Clamp(-FVector::DotProduct(Velocity,Lat)*SupportedMass*3.0,-Load*0.65,Load*0.65);
        Collision->AddForceAtLocation(Normal*Load+Fwd*Long+Lat*Lateral,Hit.ImpactPoint);
    }
    bAirborne=Contacts==0; bHasSupport=Contacts>0;
    const FVector P=GetActorLocation();
    if(FMath::Abs(P.X)>PlayBoundary || FMath::Abs(P.Y)>PlayBoundary)
    {
        SetActorLocation(FVector(FMath::Clamp(P.X,-PlayBoundary,PlayBoundary),FMath::Clamp(P.Y,-PlayBoundary,PlayBoundary),P.Z),false,nullptr,ETeleportType::TeleportPhysics);
        Collision->SetPhysicsLinearVelocity(FVector(0,0,Collision->GetPhysicsLinearVelocity().Z));
    }
}

void ASteelFrontTank::UpdateTrackRuts(double Distance)
{
    if (bAirborne || Spec.bWheeled || FMath::Abs(Distance)<0.1) return;
    if (bBot)
    {
        const auto* PC=GetWorld()->GetFirstPlayerController();
        if(!PC || !PC->GetPawn() || FVector::DistSquared(GetActorLocation(),PC->GetPawn()->GetActorLocation())>FMath::Square(8000.0)) return;
    }
    RutDistanceAccumulator+=FMath::Abs(Distance);
    if(RutDistanceAccumulator<100.0) return;
    RutDistanceAccumulator=0.0;
    auto* Material=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/Prototype/Quality/Materials/M_TankRut.M_TankRut"),nullptr,LOAD_NoWarn);
    if(!Material) return;
    RutDecals.RemoveAll([](const TWeakObjectPtr<UDecalComponent>& D){return !D.IsValid();});
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SFRut),true,this);
    for(int32 Side=0;Side<2;++Side)
    {
        const double Lateral=WebTrackLateral[Side]!=0.0?WebTrackLateral[Side]:(Side==0?-1.0:1.0)*Spec.Width*0.4;
        const FVector P=GetActorLocation()+GetActorRightVector()*Lateral;
        FHitResult Hit;
        if(!GetWorld()->LineTraceSingleByChannel(Hit,P+FVector(0,0,80),P-FVector(0,0,220),GroundChannel,Query)) continue;
        auto* Decal=UGameplayStatics::SpawnDecalAtLocation(GetWorld(),Material,FVector(18,WebTrackWidth*0.48,65),Hit.ImpactPoint,FRotator(-90,GetActorRotation().Yaw,0),75.f);
        if(Decal) RutDecals.Add(Decal);
    }
    while(RutDecals.Num()>(bBot?48:180))
    { if(auto* D=RutDecals[0].Get()) D->DestroyComponent(); RutDecals.RemoveAt(0); }
}

void ASteelFrontTank::UpdateRunningGear(double Travel, double TurnArc)
{
    if (!TrackLinks || !RoadWheels || !Sprockets) return;
    TrackTravel[0] += Travel + TurnArc;
    TrackTravel[1] += Travel - TurnArc;
    const auto UpdateWheels = [&](UInstancedStaticMeshComponent& Instances, const TArray<SteelFront::FWheel>& Wheels)
    {
        GearTransforms.Reset(Wheels.Num());
        for (int32 WI=0;WI<Wheels.Num();++WI)
        {
            const auto& Wheel=Wheels[WI];
            double Offset=0;
            if(!bBot && &Instances==RoadWheels.Get() && WheelOffsets.IsValidIndex(WI)){
                const FVector WorldCenter=Hull->GetComponentTransform().TransformPosition(Wheel.Center);double H=0;
                const double Target=(!bAirborne && GroundAt(*GetWorld(),WorldCenter,this,H))?FMath::Clamp(H-(WorldCenter.Z-Wheel.RadiusMetres*100),-12.0,12.0):0.0;
                Offset=WheelOffsets[WI]=FMath::Lerp(WheelOffsets[WI],Target,0.2);
            }
            const double Radius = Wheel.RadiusMetres;
            const double Angle = FMath::Fmod(TrackTravel[Wheel.Center.Y < 0 ? 0 : 1] / (Radius * 100.0), UE_DOUBLE_PI * 2);
            GearTransforms.Emplace(FQuat(FVector::RightVector, Angle), Wheel.Center+FVector(0,0,Offset), FVector(Radius, Wheel.WidthMetres, Radius));
        }
        Instances.BatchUpdateInstancesTransforms(0, GearTransforms, false, true, true);
    };
    UpdateWheels(*RoadWheels, RunningGear.Wheels);
    UpdateWheels(*Sprockets, RunningGear.Sprockets);
    GearTransforms.Reset(RunningGear.LinksPerTrack * 2);
    const int32 Samples = RunningGear.Loop.Num();
    const double Length = RunningGear.Length, Step = Length / Samples, LinkStep = Length / RunningGear.LinksPerTrack;
    for (int32 Side = 0; Side < 2; ++Side)
    {
        const double Lateral = Side == 0 ? -RunningGear.HalfSpan : RunningGear.HalfSpan;
        for (int32 Link = 0; Link < RunningGear.LinksPerTrack; ++Link)
        {
            double Distance = FMath::Fmod(Link * LinkStep - TrackTravel[Side], Length);
            if (Distance < 0) Distance += Length;
            const int32 Index = FMath::Min(Samples - 1, FMath::FloorToInt(Distance / Step));
            const FVector2D A = RunningGear.Loop[Index], B = RunningGear.Loop[(Index + 1) % Samples];
            const FVector2D Position = FMath::Lerp(A, B, (Distance - Index * Step) / Step);
            const double Angle = FMath::RadiansToDegrees(FMath::Atan2(B.Y - A.Y, B.X - A.X));
            GearTransforms.Emplace(FRotator(Angle, 0, 0), FVector(Position.X, Lateral, Position.Y));
        }
    }
    TrackLinks->BatchUpdateInstancesTransforms(0, GearTransforms, false, true, true);
}

void ASteelFrontTank::UpdateTrackDust(double Step)
{
    if (bAirborne || FMath::Abs(Speed) < 185.0)
    {
        DustTimer = 0.0;
        return;
    }

    DustTimer -= Step;
    if (DustTimer > 0.0) return;

    const double MotionBlend = FMath::Clamp(FMath::Abs(Speed) / 1160.0, 0.0, 1.0);
    DustTimer = FMath::Lerp(0.19, 0.105, MotionBlend);
    DustEffects.RemoveAll([](const TWeakObjectPtr<AActor>& Effect) { return !Effect.IsValid(); });

    while (DustEffects.Num() > 14)
    {
        if (auto* Oldest = DustEffects[0].Get()) Oldest->Destroy();
        DustEffects.RemoveAt(0);
    }

    UWorld& World = *GetWorld();
    const FVector Forward = GetActorForwardVector();
    const FVector Right = GetActorRightVector();
    for (const double Side : {-1.0, 1.0})
    {
        FVector Position = GetActorLocation() - Forward * 232.0 + Right * (Side * 137.0);
        double Ground = 0.0;
        if (!GroundAt(World, Position, this, Ground)) continue;
        Position.Z = Ground + 8.0;

        FActorSpawnParameters Params;
        Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
        if (auto* Dust = World.SpawnActor<ASteelFrontImpact>(Position, FRotator::ZeroRotator, Params))
        {
            Dust->BeginTrackDust();
            if (IsValid(Dust)) DustEffects.Emplace(Dust);
        }
    }
}

void ASteelFrontTank::Drive(double Step)
{
    const FVector Origin = GetActorLocation();
    const bool bDriveReleased = FMath::IsNearlyZero(Throttle) && FMath::IsNearlyZero(Steer) && !bBraking;
    AutoBrake = bDriveReleased ? FMath::Min(1.0, AutoBrake + Step / SteelFront::BrakeBuildup) : 0.0;
    double Travel = Speed * Step;
    if (!bAirborne)
    {
        if (bDriveReleased || bBraking)
        {
            const auto Motion = SteelFront::BrakeSherman(Speed, bBraking ? 1.0 : AutoBrake, Step);
            Speed = Motion.Speed;
            Travel = Motion.Travel;
        }
        else
        {
            const double Desired = (Throttle >= 0 ? Spec.Forward : Spec.Reverse) * Throttle * (bEngineDamaged ? .45 : 1.0) * (bTrackDamaged ? .20 : 1.0);
            Speed = FMath::FInterpConstantTo(Speed, Desired, Step, Desired == 0 ? 400.0 : 260.0);
            Travel = Speed * Step;
        }
        const double Direction = Speed < -10 ? -1.0 : 1.0;
        AddActorWorldRotation(FRotator(0, Steer * Direction * Spec.Traverse * Step * (bTrackDamaged ? .25 : 1.0), 0));
    }
    const FVector Forward = GetActorForwardVector();
    const FVector Right = GetActorRightVector();
    FVector Destination = Origin + Forward * Travel;
    Destination.X = FMath::Clamp(Destination.X, -PlayBoundary, PlayBoundary);
    Destination.Y = FMath::Clamp(Destination.Y, -PlayBoundary, PlayBoundary);
    const double VerticalStep = (VerticalSpeed - Gravity * Step * 0.5) * Step;
    const double NextHeight = Origin.Z + VerticalStep;

    double Center;
    const bool bFound = GroundAt(*GetWorld(), Destination, this, Center);
    if (bFound)
    {
        const double Axle = bWebStats ? Spec.Length*0.40 : 250.0;
        const double HalfTrack = bWebStats ? Spec.Width*0.40 : 121.0;
        double Front = Center, Rear = Center, Left = Center, Side = Center;
        GroundAt(*GetWorld(), Destination + Forward * Axle, this, Front);
        GroundAt(*GetWorld(), Destination - Forward * Axle, this, Rear);
        GroundAt(*GetWorld(), Destination - Right * HalfTrack, this, Left);
        GroundAt(*GetWorld(), Destination + Right * HalfTrack, this, Side);
        const double Ground = FMath::Max3(Center, (Front + Rear) * 0.5, (Left + Side) * 0.5) + RideHeight;
        const double Grade = (Front - Rear) / (2.0 * Axle);
        const double SlopeVelocity = Grade * Speed;
        const double Blend = Ease(14.0, Step);
        const double GroundPitch = FMath::Lerp(Pitch, FMath::RadiansToDegrees(FMath::Atan(Grade)), Blend);
        const double GroundRoll = FMath::Lerp(Roll, FMath::RadiansToDegrees(FMath::Atan2(Left - Side, 2.0 * HalfTrack)), Blend);

        bool bLaunch = false;
        if (bHasSupport && !bAirborne && FMath::Abs(Speed) >= 430 && LastSupport + VerticalStep > Ground)
        {
            constexpr double LookAhead = 0.27;
            double Ahead;
            if (GroundAt(*GetWorld(), Destination + Forward * (Speed * (LookAhead - Step)), this, Ahead))
            {
                const double Expected = LastSupport + (VerticalSpeed - Gravity * LookAhead * 0.5) * LookAhead;
                bLaunch = Expected > Ahead + RideHeight + 22.0;
            }
        }
        if ((bAirborne || bLaunch) && NextHeight > Ground)
        {
            bAirborne = true;
            Destination.Z = NextHeight;
            VerticalSpeed -= Gravity * Step;
            Pitch = FMath::Lerp(Pitch, FMath::RadiansToDegrees(FMath::Atan2(
                VerticalSpeed * FMath::Sign(Speed), FMath::Max(430.0, FMath::Abs(Speed)))), Ease(2.5, Step));
            Roll = FMath::Lerp(Roll, 0.0, Ease(2.5, Step));
        }
        else
        {
            const bool bLanding = bAirborne;
            Pitch = GroundPitch;
            Roll = GroundRoll;
            const double FrontOffset = FMath::Sin(FMath::DegreesToRadians(Pitch)) * Axle;
            const double SideOffset = -FMath::Sin(FMath::DegreesToRadians(Roll)) * HalfTrack;
            const double TrackHeight = FMath::Max(FMath::Max(Front - FrontOffset, Rear + FrontOffset),
                FMath::Max(Side - SideOffset, Left + SideOffset));
            const double Floor = FMath::Max(Ground, TrackHeight + RideHeight - 10);
            const double Carried = FMath::Lerp(Origin.Z + SlopeVelocity * Step, Ground, Blend);
            Destination.Z = bLanding || !bHasSupport ? Floor :
                FMath::Max(Floor, FMath::Min(Ground + 18.0, Carried));
            if (bLanding)
            {
                const double Impact = FMath::Max(0.0, SlopeVelocity - VerticalSpeed);
                Speed *= 1.0 - FMath::Min(0.29, Impact * 0.00035);
            }
            VerticalSpeed = !bHasSupport || bLanding ? SlopeVelocity :
                FMath::Lerp(VerticalSpeed, FMath::Clamp((Ground - LastSupport) / Step, -1200.0, 1200.0), Blend);
            bAirborne = false;
        }
        bHasSupport = true;
        LastSupport = Ground;
    }
    else
    {
        bAirborne = true;
        VerticalSpeed -= Gravity * Step;
        Destination.Z = NextHeight;
    }

    FHitResult Contact;
    SetActorLocation(Destination, true, &Contact);
    if (Contact.bBlockingHit)
    {
        Speed *= 0.55;
        if (bAirborne && VerticalSpeed < 0 && Contact.ImpactNormal.Z > 0.4) VerticalSpeed = 0;
    }
    Hull->SetRelativeRotation(FRotator(Pitch, 0, Roll));
}

void ASteelFrontTank::UpdateAim(double Step)
{
    const auto* Player = Cast<APlayerController>(GetController());
    if (!Player || !Player->PlayerCameraManager) return;
    FVector Eye;
    FRotator View;
    Player->GetPlayerViewPoint(Eye, View);
    const FVector End = Eye + View.Vector() * (bBattle?FMath::Min(120000.0,PlayBoundary*2):SteelFront::ShotRange);
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontAim), true, this);
    FHitResult Hit;
    GetWorld()->LineTraceSingleByChannel(Hit, Eye, End, ECC_Visibility, Query);
    const FVector Aim = Hit.bBlockingHit ? Hit.ImpactPoint : End;
    const FVector Relative = Hull->GetComponentTransform().InverseTransformPosition(Aim) - Turret->GetRelativeLocation();
    const double DesiredYaw = FMath::RadiansToDegrees(FMath::Atan2(Relative.Y, Relative.X));
    const double Yaw = FMath::FixedTurn(Turret->GetRelativeRotation().Yaw, DesiredYaw, Spec.Turret * Step);
    Turret->SetRelativeRotation(FRotator(0, Spec.bFixed?0.0:Yaw, 0));
    const FVector Ahead = Turret->GetComponentTransform().InverseTransformPosition(Aim) - GunMount;
    const double RangeAhead = FMath::Max(260.0, Ahead.X);
    const double Flight = FMath::Max(0.0, RangeAhead - Muzzle->GetRelativeLocation().X) / ShotSpeed();
    const double AimPitch = FMath::RadiansToDegrees(FMath::Atan2(Ahead.Z + Gravity * Flight * Flight * 0.5, RangeAhead));
    const double Current = Gun->GetRelativeRotation().Pitch;
    const double DesiredPitch = FMath::Clamp(AimPitch, -Spec.Depression, Spec.Elevation);
    Gun->SetRelativeRotation(FRotator(FMath::FixedTurn(Current, DesiredPitch, Spec.Gun * Step), 0, 0));
    Gun->SetRelativeLocation(GunMount - Gun->GetRelativeRotation().Vector() * Recoil);

    const FVector Start = Muzzle->GetComponentLocation();
    AimImpact = Start;
    if (GetWorld()->LineTraceSingleByChannel(Hit, Gun->GetComponentLocation(), Start, ECC_Visibility, Query))
    {
        AimImpact = Hit.ImpactPoint;
    }
    else
    {
        FVector Velocity = Muzzle->GetForwardVector() * ShotSpeed();
        constexpr int32 Steps = 12;
        const double TraceStep = ShotLife() / Steps;
        for (int32 Index = 0; Index < Steps; ++Index)
        {
            if (TraceRoundStep(*GetWorld(), Query, AimImpact, Velocity, TraceStep, Hit)) break;
        }
    }
    AimDistance = FVector::Distance(Start, AimImpact);
}

void ASteelFrontTank::SetGunMount(const FVector& Mount)
{
    GunMount = Mount;
    Gun->SetRelativeLocation(GunMount);
}

void ASteelFrontTank::Fire()
{
    auto* Player = Cast<APlayerController>(GetController());
    if (!Player && !bBot) return;
    if (!bBot && (!bStarted || Player->bShowMouseCursor)) { StartPractice(); return; }
    if (!IsAlive() || Reload > 0.0 || bGunDamaged) return;
    if(bBattle){auto* Mode=GetWorld()->GetAuthGameMode<ASteelFrontMode>();if(!Mode||!Mode->IsMatchActive())return;}
    if (bBot && AmmoCounts.IsValidIndex(SelectedShell) && AmmoCounts[SelectedShell]<=0) { for(int32 I=0;I<AmmoCounts.Num();++I) if(AmmoCounts[I]>0){SelectShell(I);break;} }
    if (AmmoCounts.IsValidIndex(SelectedShell)) { if (AmmoCounts[SelectedShell]<=0) return; --AmmoCounts[SelectedShell]; }
    Reload = ReloadDuration;
    Recoil = bHighExplosive ? 16.0 : 13.0;
    CameraKick = bHighExplosive ? 1.28 : 0.92;
    CameraRollKick = FMath::FRandRange(-0.14f, 0.14f);

    const FVector Start = Muzzle->GetComponentLocation();
    PlayBattleAudio(*GetWorld(),TEXT("Cannon"),Start,.95f,bHighExplosive?.92f:1.f);
    FActorSpawnParameters FlashParams;
    FlashParams.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    if (auto* MuzzleFlash = GetWorld()->SpawnActor<ASteelFrontImpact>(
        Start, FRotator::ZeroRotator, FlashParams))
    {
        MuzzleFlash->BeginMuzzleFlash(Muzzle->GetForwardVector());
    }
    ShowFlash(*GetWorld(), Start, bHighExplosive ? 16500.0f : 13000.0f, 520.0f);
    double UnitRadius;
    do { UnitRadius = SteelFront::DispersionSample(FMath::FRand(), FMath::FRand()); } while (UnitRadius >= 1.0);
    const double Radius = FMath::Tan(DispersionRadians()) * UnitRadius;
    const double Angle = FMath::FRand() * UE_DOUBLE_PI * 2.0;
    const FVector Direction = (Muzzle->GetForwardVector() + Radius *
        (Muzzle->GetRightVector() * FMath::Cos(Angle) + Muzzle->GetUpVector() * FMath::Sin(Angle))).GetSafeNormal();
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontShot), true, this);
    FHitResult Hit;
    UWorld& World = *GetWorld();
    if (World.LineTraceSingleByChannel(Hit, Gun->GetComponentLocation(), Start, ECC_Visibility, Query))
    {
        ResolveImpact(Hit, bHighExplosive, ShotShell(), Direction, 0.0);
        return;
    }
    const FVector Velocity = Direction * ShotSpeed();
    Rounds.Add(SteelFront::FPracticeRound{
        Start, Velocity, TWeakObjectPtr<AActor>(SpawnTracer(World, Start, Velocity)),
        ShotLife(), bHighExplosive, ShotShell(), 0.0});
}

void ASteelFrontTank::UpdateRounds(double Step)
{
    UWorld& World = *GetWorld();
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontShot), true, this);
    for (int32 Index = Rounds.Num() - 1; Index >= 0; --Index)
    {
        auto& Round = Rounds[Index];
        const double TravelStep = FMath::Min(Step, Round.Lifetime);
        FHitResult Hit;
        const FVector Previous=Round.Position;
        const bool bHit = TraceRoundStep(World, Query, Round.Position, Round.Velocity, TravelStep, Hit);
        Round.Distance+=FVector::Distance(Previous,Round.Position)*.01;
        Round.Lifetime -= TravelStep * (bHit ? Hit.Time : 1.0);
        if (bHit) ResolveImpact(Hit, Round.bHighExplosive, Round.Shell, Round.Velocity.GetSafeNormal(),Round.Distance);
        const bool bFinished = bHit || Round.Lifetime <= 0.0;
        if (auto* Tracer = Round.Tracer.Get())
        {
            const double Travel = Round.Velocity.Size() * 0.015;
            MoveTracer(*Tracer, Round.Position, Round.Velocity, Travel);
            if (bFinished) Tracer->SetLifeSpan(0.045f);
        }
        if (bFinished) Rounds.RemoveAtSwap(Index);
    }
}

void ASteelFrontTank::ResolveImpact(const FHitResult& Hit, bool bExplosive, const SteelFront::FWebShell& Shell,const FVector& Direction,double Distance)
{
    UWorld& World = *GetWorld();
    if (auto* Mode = World.GetAuthGameMode<ASteelFrontMode>()) Mode->RegisterHit(Hit.GetComponent());
    if (auto* Component=Hit.GetComponent(); Component && Component->ComponentHasTag(TEXT("SFDestructible")))
    {
        if (Component->ComponentHasTag(TEXT("SFDamaged")) || bExplosive)
        {
            Component->SetVisibility(false); Component->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            SpawnDebrisPieces(World,Hit.ImpactPoint,Direction,Hit.ImpactNormal,bExplosive);
        }
        else { Component->ComponentTags.Add(TEXT("SFDamaged")); SpawnDebrisPieces(World,Hit.ImpactPoint,Direction,Hit.ImpactNormal,false); }
    }
    if(bBattle)if(auto* Target=Cast<ASteelFrontTank>(Hit.GetActor()))Target->ReceiveBattleHit(Hit,Shell,Direction,Distance,Team);
    PlayBattleAudio(World,TEXT("Impact"),Hit.ImpactPoint,.62f,bExplosive?.85f:1.f);
    const FVector Normal = Hit.ImpactNormal.IsNearlyZero() ? FVector::UpVector : Hit.ImpactNormal;
    const FVector Origin = Hit.ImpactPoint + Normal * 7.0;
    ShowFlash(World, Origin, bExplosive ? 23500.f : 7400.f, bExplosive ? 1000.f : 280.f);
    ImpactEffects.RemoveAll([](const TWeakObjectPtr<AActor>& Effect) { return !Effect.IsValid(); });
    if (ImpactEffects.Num() >= 6)
    {
        if (auto* Oldest = ImpactEffects[0].Get()) Oldest->Destroy();
        ImpactEffects.RemoveAt(0);
    }
    FActorSpawnParameters Params;
    Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    if (auto* Effect = World.SpawnActor<ASteelFrontImpact>(Origin, FRotator::ZeroRotator, Params))
    {
        Effect->BeginBurst(Normal, bExplosive);
        if (IsValid(Effect)) ImpactEffects.Emplace(Effect);
    }
}

void ASteelFrontTank::ToggleScope()
{
    const auto* Player = Cast<APlayerController>(GetController());
    if (!Player || Player->bShowMouseCursor || !bStarted) return;
    bScoped = !bScoped;
    Arm->TargetArmLength = bScoped ? 0.f : 1050.f;
    Arm->SetRelativeLocation(bScoped ? FVector(125, 0, 158) : FVector(0, 0, 210));
    Arm->bEnableCameraLag = !bScoped;
    Camera->SetFieldOfView(bScoped ? 23.f : 68.f);
    CameraKick = 0.0;
    CameraRollKick = 0.0;
    Camera->SetRelativeLocation(FVector::ZeroVector);
    Camera->SetRelativeRotation(FRotator::ZeroRotator);
    Hull->SetVisibility(!bScoped, true);
}

void ASteelFrontTank::StartPractice()
{
    if (auto* Player = Cast<APlayerController>(GetController()))
    {
        bStarted = true;
        Player->bShowMouseCursor = false;
        FInputModeGameOnly Mode;
        Mode.SetConsumeCaptureMouseDown(false);
        Player->SetInputMode(Mode);
    }
}

void ASteelFrontTank::ReleaseMouse()
{
    if (auto* Player = Cast<APlayerController>(GetController()))
    {
        Player->bShowMouseCursor = true;
        Player->SetInputMode(FInputModeGameAndUI());
    }
}

void ASteelFrontTank::ResetTargets()
{
    for (const auto& Round : Rounds) if (auto* Tracer = Round.Tracer.Get()) Tracer->Destroy();
    Rounds.Reset();
    for (const auto& Effect : ImpactEffects) if (auto* Actor = Effect.Get()) Actor->Destroy();
    ImpactEffects.Reset();
    for (const auto& Effect : DustEffects) if (auto* Actor = Effect.Get()) Actor->Destroy();
    DustEffects.Reset();
    DustTimer = 0.0;
    if (auto* Mode = GetWorld()->GetAuthGameMode<ASteelFrontMode>()) Mode->ResetTargets();
}

void ASteelFrontTank::ConfigureCombat(const SteelFront::FWebSpec& InSpec,bool InBot,int32 InTeam,double InBoundary,bool bUseWebStats)
{
    Spec=InSpec;bBot=InBot;Team=InTeam;PlayBoundary=InBoundary;bWebStats=bUseWebStats;
    ReloadDuration=bUseWebStats?Spec.Reload:1.15;InitialTransform=GetActorTransform();Health=Spec.HP;
    TurretHitbox->SetBoxExtent(FVector(Spec.TurretLength*.48,Spec.TurretWidth*.48,Spec.TurretHeight*.5));TurretHitbox->SetRelativeLocation(FVector(0,0,Spec.TurretHeight*.5));
    if(bUseWebStats)Collision->SetBoxExtent(FVector(Spec.Length*.48,Spec.Width*.48,FMath::Min(75.0,Spec.Height*.40)));
    if(bWebStats)for(const auto& Sh:Spec.Shells)AmmoCounts.Add(Sh.Count);
    SelectShell(0);if(bBot){AutoPossessAI=EAutoPossessAI::Disabled;bStarted=true;}
    WebTrackWidth=Spec.TrackWidth; WebTrackLinkPitch=Spec.TrackPitch;
    if (!Spec.bWheeled && WebWheelPivots.Num() >= 4)
    {
        double Lowest[2]={1e9,1e9};
        for (int32 I=0; I<WebWheelRadii.Num(); ++I)
            Lowest[WebWheelSides[I]]=FMath::Min(Lowest[WebWheelSides[I]],WebWheelBaseLocations[I].Z-WebWheelRadii[I]);
        for (int32 I=0; I<WebWheelRadii.Num(); ++I)
            if (WebWheelBaseLocations[I].Z-WebWheelRadii[I] <= Lowest[WebWheelSides[I]]+14.0) SuspensionIndices.Add(I);
    }
    UpdateWebTrackLinks();
}
void ASteelFrontTank::SetBattleMode(bool Enabled){bBattle=Enabled;Collision->SetCollisionResponseToChannel(ECC_Visibility,Enabled?ECR_Block:ECR_Ignore);TurretHitbox->SetCollisionEnabled(Enabled&&Spec.TurretHeight>15?ECollisionEnabled::QueryOnly:ECollisionEnabled::NoCollision);}
double ASteelFrontTank::ShotSpeed() const{return bWebStats&&Spec.Shells.IsValidIndex(SelectedShell)?Spec.Shells[SelectedShell].Velocity:SteelFront::ShellSpeed;}
SteelFront::FWebShell ASteelFrontTank::ShotShell() const{if(bWebStats&&Spec.Shells.IsValidIndex(SelectedShell))return Spec.Shells[SelectedShell];SteelFront::FWebShell S;S.HE=bHighExplosive;S.Damage=bHighExplosive?420:340;return S;}
double ASteelFrontTank::ShotLife() const{return bBattle?FMath::Clamp(120000.0/ShotSpeed(),.4,5.0):SteelFront::ShotLifetime;}
void ASteelFrontTank::SelectShell(int32 Index){if(bWebStats&&!Spec.Shells.IsEmpty()){if(!Spec.Shells.IsValidIndex(Index))return;SelectedShell=Index;bHighExplosive=Spec.Shells[Index].HE;}else if(Index<2){SelectedShell=Index;bHighExplosive=Index==1;}}
FString ASteelFrontTank::AmmoLabel() const{if(bWebStats&&Spec.Shells.IsValidIndex(SelectedShell))return FString::Printf(TEXT("%s (%d)"),*Spec.Shells[SelectedShell].Name,AmmoCounts.IsValidIndex(SelectedShell)?AmmoCounts[SelectedShell]:0);return bHighExplosive?TEXT("HE"):TEXT("AP");}
FString ASteelFrontTank::ModuleLabel() const{FString M;if(bEngineDamaged)M+=TEXT("ENGINE ");if(bTrackDamaged)M+=TEXT("TRACK ");if(bGunDamaged)M+=TEXT("GUN ");return M.IsEmpty()?TEXT("SYSTEMS OK"):M;}
void ASteelFrontTank::ReceiveBattleHit(const FHitResult& Hit,const SteelFront::FWebShell& Shell,const FVector& Direction,double Distance,int32 SourceTeam){if(!IsAlive()||SourceTeam==Team)return;
    const FVector L=GetActorTransform().InverseTransformPosition(Hit.ImpactPoint);
    // Abstract game balance only, using imported plate and projectile game fields.
    const bool bTurret=Hit.GetComponent()==TurretHitbox.Get();
    const FTransform Frame=bTurret?Turret->GetComponentTransform():Hull->GetComponentTransform();
    const FVector N=Frame.InverseTransformVectorNoScale(Hit.ImpactNormal).GetSafeNormal();
    const FVector D=Frame.InverseTransformVectorNoScale(Direction).GetSafeNormal();
    const int32 Face=FMath::Abs(N.Z)>FMath::Max(FMath::Abs(N.X),FMath::Abs(N.Y))?(N.Z>=0?3:4):FMath::Abs(N.X)>=FMath::Abs(N.Y)?(N.X>=0?0:2):1;
    const auto& Plate=(bTurret?Spec.TurretArmor:Spec.HullArmor)[Face];
    const double Slope=FMath::DegreesToRadians(Plate.Slope);const FVector Normal=Face<3?(N*FMath::Cos(Slope)+FVector::UpVector*FMath::Sin(Slope)).GetSafeNormal():N;
    const double Cos=FMath::Clamp(FMath::Abs(FVector::DotProduct(D,Normal)),.05,1.0);
    const double Effective=Plate.Thickness/Cos;const double Falloff=Shell.Type==TEXT("APCR")?.35:Shell.Type==TEXT("APFSDS")?.06:Shell.Type==TEXT("APDS")?.13:Shell.Type==TEXT("APCBC")?.18:0.0;
    const double Pen=Shell.Pen*FMath::Max(.35,1.0-Falloff*FMath::Max(0.0,Distance-100)/1000.0)*FMath::FRandRange(.92f,1.08f);
    const bool bPen=Pen>=Effective;const double Damage=bPen?Shell.Damage*FMath::FRandRange(.85f,1.15f):Shell.HE?Shell.Damage*.15:0.0;
    if(Damage<=0)return;Health=FMath::Max(0.0,Health-Damage);
    if(Health<=0){Speed=0;Throttle=Steer=0;Collision->SetCollisionResponseToChannel(ECC_Visibility,ECR_Block);return;}
    if(FMath::Abs(L.Y)>Spec.Width*.30&&FMath::FRand()<.32)bTrackDamaged=true;
    if(L.X<-Spec.Length*.25&&FMath::FRand()<.32)bEngineDamaged=true;
    if((bTurret||L.X>Spec.Length*.20)&&FMath::FRand()<.18)bGunDamaged=true;
}
void ASteelFrontTank::RepairKit(){if(!bBattle||!IsAlive()||RepairCharges<=0||RepairCooldown>0||(!bEngineDamaged&&!bTrackDamaged&&!bGunDamaged))return;--RepairCharges;RepairCooldown=45;bEngineDamaged=bTrackDamaged=bGunDamaged=false;}
void ASteelFrontTank::ResetCombat(){
    WebTrackPathOffsets.Reset();
    bWebTrackDetail = false;
    if(bChaosPhysicsEnabled){Collision->SetPhysicsLinearVelocity(FVector::ZeroVector);Collision->SetPhysicsAngularVelocityInDegrees(FVector::ZeroVector);Collision->SetSimulatePhysics(false);Collision->SetCollisionObjectType(ECC_Pawn);bChaosPhysicsEnabled=false;}SetActorTransform(InitialTransform,false,nullptr,ETeleportType::TeleportPhysics);Health=Spec.HP;Speed=VerticalSpeed=Reload=Recoil=Dispersion=0;TrackTravel[0]=TrackTravel[1]=0;SurfaceDust=0;SurfaceUpdateTimer=0;WebWheelTraceTimer=0;if(WebHullMaterial){WebHullMaterial->SetScalarParameterValue(TEXT("TrackScrollLeft"),0.0f);WebHullMaterial->SetScalarParameterValue(TEXT("TrackScrollRight"),0.0f);WebHullMaterial->SetScalarParameterValue(TEXT("DustAmount"),0.0f);}if(WebTrackMaterial){WebTrackMaterial->SetScalarParameterValue(TEXT("TrackScrollLeft"),0.0f);WebTrackMaterial->SetScalarParameterValue(TEXT("TrackScrollRight"),0.0f);}if(WebWheelMaterial){WebWheelMaterial->SetScalarParameterValue(TEXT("TrackScrollLeft"),0.0f);WebWheelMaterial->SetScalarParameterValue(TEXT("TrackScrollRight"),0.0f);WebWheelMaterial->SetScalarParameterValue(TEXT("DustAmount"),0.0f);}for(int32 I=0;I<WebWheelPivots.Num();++I){if(WebWheelPivots[I]&&WebWheelBaseLocations.IsValidIndex(I))WebWheelPivots[I]->SetRelativeLocation(WebWheelBaseLocations[I]);if(WebWheelPivots[I])WebWheelPivots[I]->SetRelativeRotation(FRotator::ZeroRotator);if(WebWheelOffsets.IsValidIndex(I))WebWheelOffsets[I]=0;if(WebWheelVelocities.IsValidIndex(I))WebWheelVelocities[I]=0;if(WebWheelTargetOffsets.IsValidIndex(I))WebWheelTargetOffsets[I]=0;}Pitch=Roll=0;Hull->SetRelativeRotation(FRotator::ZeroRotator);Turret->SetRelativeRotation(FRotator::ZeroRotator);Gun->SetRelativeRotation(FRotator::ZeroRotator);Gun->SetRelativeLocation(GunMount);Throttle=Steer=0;bAirborne=bHasSupport=false;RepairCooldown=0;RepairCharges=2;bEngineDamaged=bTrackDamaged=bGunDamaged=false;for(auto& Round:Rounds)if(auto* A=Round.Tracer.Get())A->Destroy();Rounds.Reset();AmmoCounts.Reset();if(bWebStats)for(const auto& Sh:Spec.Shells)AmmoCounts.Add(Sh.Count);SelectShell(0);}
void ASteelFrontTank::UpdateBot(double Step){
    auto* Mode=GetWorld()->GetAuthGameMode<ASteelFrontMode>();if(!Mode)return;ASteelFrontTank* Target=nullptr;double Closest=TNumericLimits<double>::Max();
    for(const auto& Unit:Mode->Units()){auto* U=Unit.Get();if(!IsValid(U)||!U->IsAlive()||U->GetTeam()==Team)continue;const double D=FVector::DistSquared(U->GetActorLocation(),GetActorLocation());if(D<Closest){Closest=D;Target=U;}}
    if(!Target){Throttle=Steer=0;return;}const FVector Delta=Target->GetActorLocation()-GetActorLocation();const double Distance=Delta.Size2D();
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontBot),true,this);FHitResult Hit;
    const FVector Sight=Muzzle->GetComponentLocation();const bool bBlocked=GetWorld()->LineTraceSingleByChannel(Hit,Sight,Target->GetActorLocation(),ECC_Visibility,Query)&&Hit.GetActor()!=Target;
    double Error=FMath::FindDeltaAngleDegrees(GetActorRotation().Yaw,Delta.Rotation().Yaw);
    FHitResult Obstacle;const bool bObstacle=GetWorld()->LineTraceSingleByChannel(Obstacle,GetActorLocation()+FVector(0,0,20),GetActorLocation()+GetActorForwardVector()*850+FVector(0,0,20),ECC_Visibility,Query)&&Obstacle.GetActor()!=Target;
    if(bObstacle)Error=Error>=0?-65:65;
    Steer=FMath::Clamp(Error/36.0,-1.0,1.0);Throttle=(Distance>9500||bBlocked)?(FMath::Abs(Error)>60?.12:.55):0;
    const FVector Local=Hull->GetComponentTransform().InverseTransformPosition(Target->GetActorLocation())-Turret->GetRelativeLocation();
    const double DesiredYaw=FMath::RadiansToDegrees(FMath::Atan2(Local.Y,Local.X));const double Yaw=FMath::FixedTurn(Turret->GetRelativeRotation().Yaw,DesiredYaw,Spec.Turret*Step);Turret->SetRelativeRotation(FRotator(0,Spec.bFixed?0:Yaw,0));
    const FVector Aim=Turret->GetComponentTransform().InverseTransformPosition(Target->GetActorLocation())-GunMount;const double T=Distance/ShotSpeed();const double Angle=FMath::Clamp(FMath::RadiansToDegrees(FMath::Atan2(Aim.Z+Gravity*T*T*.5,FMath::Max(1.0,Aim.X))),-Spec.Depression,Spec.Elevation);Gun->SetRelativeRotation(FRotator(FMath::FixedTurn(Gun->GetRelativeRotation().Pitch,Angle,Spec.Gun*Step),0,0));
    if(bGunDamaged)RepairKit();if(!bBlocked&&Distance<26000&&FMath::Abs(FMath::FindDeltaAngleDegrees(Spec.bFixed?0:Yaw,DesiredYaw))<3.0&&FMath::Abs(Gun->GetRelativeRotation().Pitch-Angle)<2.5)Fire();
}

void ASteelFrontHud::DrawHUD()
{
    Super::DrawHUD();
    if (!Canvas) return;

    const FLinearColor Ink(0.025f, 0.038f, 0.047f, 0.91f);
    const FLinearColor Text(0.94f, 0.95f, 0.91f);
    const FLinearColor Muted(0.62f, 0.72f, 0.75f);
    const FLinearColor Gold(0.91f, 0.66f, 0.31f);
    const FLinearColor Ready(0.50f, 0.84f, 0.65f);
    const FLinearColor Line(0.22f, 0.29f, 0.31f, 0.92f);
    const float Scale = FMath::Clamp(FMath::Min(Canvas->SizeX / 1280.f, Canvas->SizeY / 720.f), 0.5f, 2.f);
    const float Margin = 24.f * Scale;
    const float CX = Canvas->SizeX * 0.5f, CY = Canvas->SizeY * 0.5f;
    const auto* Tank = Cast<ASteelFrontTank>(GetOwningPawn());
    auto* Player = GetOwningPlayerController();

    if (!Tank || !Tank->IsPracticing() || (Player && Player->bShowMouseCursor))
    {
        const bool bResume = Tank && Tank->IsPracticing();
        const float X = 2 * Margin;
        const float Y = CY - 88.f * Scale;
        DrawRect(Ink, X, Y, 438.f * Scale, 190.f * Scale);
        DrawRect(Gold, X, Y, 3.f * Scale, 190.f * Scale);
        DrawText(TEXT("STEEL FRONT"), Text, X + 22.f * Scale, Y + 20.f * Scale, nullptr, 2.5f * Scale);
        DrawText(Tank ? Tank->VehicleName() : FString(TEXT("ARMOURED GUNNERY")), Gold,
            X + 23.f * Scale, Y + 68.f * Scale, nullptr, 0.91f * Scale);
        DrawLine(X + 22.f * Scale, Y + 91.f * Scale, X + 414.f * Scale, Y + 91.f * Scale, Line, Scale);
        DrawText(TEXT("WASD  Drive     Mouse  Aim     LMB  Fire"),
            Muted, X + 23.f * Scale, Y + 106.f * Scale, nullptr, 0.98f * Scale);
        DrawText(TEXT("RMB Optic   1-3 Shell   4 Repair   R Reset"),
            Muted, X + 23.f * Scale, Y + 130.f * Scale, nullptr, 0.98f * Scale);
        const TCHAR* Action = !Tank ? TEXT("Check Steel Front logs for map data.") :
            bResume ? TEXT("ENTER   RESUME MISSION") : TEXT("ENTER   DEPLOY");
        DrawText(Action, Gold, X + 23.f * Scale, Y + 160.f * Scale, nullptr, 1.12f * Scale);
        return;
    }

    const auto* Mode = GetWorld()->GetAuthGameMode<ASteelFrontMode>();
    const int32 Hits = Mode ? Mode->Hits() : 0;
    const int32 Total = Mode ? Mode->TotalTargets() : 0;
    const bool bCleared = Total > 0 && Hits == Total;
    const bool bBattle=Mode&&Mode->IsBattle();

    // Mission state.
    DrawRect(Ink, Margin, Margin, 272.f * Scale, 75.f * Scale);
    DrawRect(Gold, Margin, Margin, 3.f * Scale, 75.f * Scale);
    DrawText(bBattle?Mode->MapTitle()+TEXT(" / TEAM BATTLE"):TEXT("NORMANDY  /  GUNNERY RANGE"), Muted,
        Margin + 14.f * Scale, Margin + 9.f * Scale, nullptr, 0.91f * Scale);
    DrawText(bBattle?FString::Printf(TEXT("BLUE %d   /   RED %d  |  %02d:%02d"),Mode->AliveOnTeam(0),Mode->AliveOnTeam(1),int32(Mode->RemainingTime())/60,int32(Mode->RemainingTime())%60):bCleared ? FString(TEXT("RANGE CLEARED  ·  R TO RESET")) :
        FString::Printf(TEXT("%02d  /  %02d     TARGETS"), Hits, Total),
        bCleared ? Ready : Text, Margin + 14.f * Scale, Margin + 35.f * Scale, nullptr, 1.22f * Scale);

    // Vehicle and optic identification.
    const float VehicleW = 226.f * Scale;
    const float VehicleX = Canvas->SizeX - Margin - VehicleW;
    DrawRect(Ink, VehicleX, Margin, VehicleW, 75.f * Scale);
    DrawRect(Gold, VehicleX, Margin, 3.f * Scale, 75.f * Scale);
    DrawText(Tank->VehicleName().Left(30), Muted,
        VehicleX + 14.f * Scale, Margin + 9.f * Scale, nullptr, 0.89f * Scale);
    DrawText(Tank->IsScoped() ? TEXT("OPTIC  ·  3.0×") : TEXT("OPTIC  ·  1.0×"),
        Gold, VehicleX + 14.f * Scale, Margin + 35.f * Scale, nullptr, 1.15f * Scale);

    // Compact heading tape.
    const float CompassW = 286.f * Scale;
    const float CompassX = CX - CompassW * 0.5f;
    const float CompassY = Margin;
    DrawRect(Ink, CompassX, CompassY, CompassW, 43.f * Scale);
    const float Heading = Player ? FRotator::ClampAxis(Player->GetControlRotation().Yaw) : 0.0f;
    const int32 BaseHeading = FMath::RoundToInt(Heading / 10.0f) * 10;
    for (int32 Index = -4; Index <= 4; ++Index)
    {
        const float Bearing = float(BaseHeading + Index * 10);
        const float Delta = FMath::FindDeltaAngleDegrees(Heading, Bearing);
        const float MarkX = CX + Delta * 2.55f * Scale;
        const float MarkTop = CompassY + (Index == 0 ? 8.f : 13.f) * Scale;
        DrawLine(MarkX, MarkTop, MarkX, CompassY + 26.f * Scale,
            Index == 0 ? Gold : Muted, Index == 0 ? 1.8f * Scale : Scale);
        if (Index % 3 == 0)
        {
            const int32 Normalized = (FMath::RoundToInt(Bearing) % 360 + 360) % 360;
            const TCHAR* Cardinal = Normalized == 0 ? TEXT("N") : Normalized == 90 ? TEXT("E") :
                Normalized == 180 ? TEXT("S") : Normalized == 270 ? TEXT("W") : nullptr;
            if (Cardinal)
                DrawText(Cardinal, Text, MarkX - 4.f * Scale, CompassY + 27.f * Scale, nullptr, 0.72f * Scale);
        }
    }
    DrawText(FString::Printf(TEXT("%03.0f°"), Heading), Gold,
        CX - 18.f * Scale, CompassY + 26.f * Scale, nullptr, 0.78f * Scale);

    // Mobility and gun status.
    const float StatusY = Canvas->SizeY - Margin - 108.f * Scale;
    DrawRect(Ink, Margin, StatusY, 252.f * Scale, 82.f * Scale);
    DrawText(FString::Printf(TEXT("%02.0f km/h"), Tank->SpeedKmh()), Text,
        Margin + 13.f * Scale, StatusY + 7.f * Scale, nullptr, 1.52f * Scale);
    DrawText(Tank->IsAutoBraking() ? TEXT("AUTO BRAKE") : TEXT("TRACK DRIVE"),
        Tank->IsAutoBraking() ? Gold : Muted, Margin + 142.f * Scale,
        StatusY + 16.f * Scale, nullptr, 0.82f * Scale);
    const float SpeedRatio = FMath::Clamp(float(Tank->SpeedKmh() / 42.0), 0.0f, 1.0f);
    DrawRect(Line, Margin + 13.f * Scale, StatusY + 40.f * Scale, 225.f * Scale, 4.f * Scale);
    DrawRect(Gold, Margin + 13.f * Scale, StatusY + 40.f * Scale,
        225.f * Scale * SpeedRatio, 4.f * Scale);
    const FLinearColor LoadColor = Tank->IsReloading() ? Gold : Ready;
    DrawText(Tank->IsReloading() ? TEXT("RELOADING") : TEXT("GUN READY"),
        LoadColor, Margin + 13.f * Scale, StatusY + 51.f * Scale, nullptr, 0.91f * Scale);
    DrawText(Tank->AmmoLabel().Left(14),
        Gold, Margin + 121.f * Scale, StatusY + 51.f * Scale, nullptr, 0.78f * Scale);
    DrawRect(Line, Margin + 13.f * Scale, StatusY + 72.f * Scale, 225.f * Scale, 3.f * Scale);
    DrawRect(LoadColor, Margin + 13.f * Scale, StatusY + 72.f * Scale,
        225.f * Scale * Tank->ReloadProgress(), 3.f * Scale);

    DrawText(TEXT("WASD  DRIVE     LMB  FIRE     RMB  OPTIC     1 / 2  AP / HE     R  RESET     ESC  CURSOR"),
        Text, Margin, Canvas->SizeY - Margin - 9.f * Scale, nullptr, 0.88f * Scale);

    if(bBattle){
        const float MX=Canvas->SizeX-Margin-180*Scale,MY=Canvas->SizeY-Margin-205*Scale,MW=180*Scale;
        DrawRect(Ink,MX,MY,MW,MW);DrawRect(Line,MX+MW*.5,MY,1,MW);DrawRect(Line,MX,MY+MW*.5,MW,1);
        for(const auto& Unit:Mode->Units()){const auto* U=Unit.Get();if(!IsValid(U)||!U->IsAlive())continue;const FVector P=U->GetActorLocation();const float PX=MX+MW*(.5+FMath::Clamp(P.Y/(Mode->MapHalf()*2),-.48,.48));const float PY=MY+MW*(.5-FMath::Clamp(P.X/(Mode->MapHalf()*2),-.48,.48));DrawRect(U==Tank?Gold:U->GetTeam()==0?Ready:FLinearColor(.9,.25,.18),PX-2*Scale,PY-2*Scale,4*Scale,4*Scale);}
        DrawRect(Ink,Margin,StatusY-60*Scale,252*Scale,54*Scale);DrawText(FString::Printf(TEXT("HP %.0f / %.0f  |  KIT %d"),Tank->GetHealth(),Tank->GetMaxHealth(),Tank->RepairsLeft()),Text,Margin+12*Scale,StatusY-54*Scale,nullptr,.9f*Scale);DrawRect(Line,Margin+12*Scale,StatusY-36*Scale,228*Scale,5*Scale);DrawRect(Ready,Margin+12*Scale,StatusY-36*Scale,228*Scale*FMath::Clamp(Tank->GetHealth()/Tank->GetMaxHealth(),0.0,1.0),5*Scale);DrawText(Tank->ModuleLabel(),Gold,Margin+12*Scale,StatusY-27*Scale,nullptr,.75f*Scale);
        if(!Mode->IsMatchActive()||!Tank->IsAlive()){DrawRect(Ink,CX-170*Scale,CY-62*Scale,340*Scale,90*Scale);const FString Result=!Mode->IsMatchActive()?(Mode->AliveOnTeam(0)>Mode->AliveOnTeam(1)?TEXT("VICTORY"):Mode->AliveOnTeam(1)>Mode->AliveOnTeam(0)?TEXT("DEFEAT"):TEXT("DRAW")):TEXT("VEHICLE DISABLED");DrawText(Result,Gold,CX-92*Scale,CY-47*Scale,nullptr,1.6f*Scale);DrawText(TEXT("R  /  RESTART BATTLE"),Text,CX-83*Scale,CY-7*Scale,nullptr,.9f*Scale);}
    }
    // Ballistic impact marker follows the actual gun solution, not just the camera centre.
    FVector2D Reticle;
    if (Player && Player->ProjectWorldLocationToScreen(Tank->GetAimImpact(), Reticle, true))
    {
        const double Fov = Player->PlayerCameraManager ? Player->PlayerCameraManager->GetFOVAngle() : 68.0;
        const float Radius = float(FMath::Tan(Tank->DispersionRadians()) * CX /
            FMath::Tan(FMath::DegreesToRadians(Fov * 0.5)));
        const float X = Reticle.X, Y = Reticle.Y;
        const FLinearColor ReticleColor = Tank->IsReloading() ? Muted : Ready;
        for (int32 Index = 0; Index < 40; ++Index)
        {
            const double A = Index * UE_DOUBLE_PI / 20.0;
            const double B = (Index + 1) * UE_DOUBLE_PI / 20.0;
            DrawLine(X + Radius * FMath::Cos(A), Y + Radius * FMath::Sin(A),
                X + Radius * FMath::Cos(B), Y + Radius * FMath::Sin(B),
                ReticleColor, 1.25f * Scale);
        }
        DrawRect(ReticleColor, X - Scale, Y - Scale, 2.f * Scale, 2.f * Scale);
        DrawText(FString::Printf(TEXT("%.0f m"), Tank->AimDistanceMetres()), Text,
            X + Radius + 8.f * Scale, Y + Radius + 4.f * Scale, nullptr, Scale);
    }

    // A restrained optical reticle makes the scoped view readable without obscuring the target.
    if (Tank->IsScoped())
    {
        const float ScopeRadius = FMath::Min(CX, CY) * 0.77f;
        for (int32 Index = 0; Index < 72; ++Index)
        {
            const double A = Index * UE_DOUBLE_PI / 36.0;
            const double B = (Index + 1) * UE_DOUBLE_PI / 36.0;
            DrawLine(CX + ScopeRadius * FMath::Cos(A), CY + ScopeRadius * FMath::Sin(A),
                CX + ScopeRadius * FMath::Cos(B), CY + ScopeRadius * FMath::Sin(B),
                Line, 2.0f * Scale);
        }
        DrawLine(CX - ScopeRadius * 0.76f, CY, CX - 13.f * Scale, CY, Muted, Scale);
        DrawLine(CX + 13.f * Scale, CY, CX + ScopeRadius * 0.76f, CY, Muted, Scale);
        DrawLine(CX, CY - ScopeRadius * 0.76f, CX, CY - 13.f * Scale, Muted, Scale);
        DrawLine(CX, CY + 13.f * Scale, CX, CY + ScopeRadius * 0.76f, Muted, Scale);
        for (int32 Tick = 1; Tick <= 6; ++Tick)
        {
            const float Offset = Tick * 22.f * Scale;
            const float Length = (Tick % 2 == 0 ? 8.f : 4.f) * Scale;
            DrawLine(CX - Offset, CY - Length, CX - Offset, CY + Length, Muted, Scale);
            DrawLine(CX + Offset, CY - Length, CX + Offset, CY + Length, Muted, Scale);
            DrawLine(CX - Length, CY - Offset, CX + Length, CY - Offset, Muted, Scale);
            DrawLine(CX - Length, CY + Offset, CX + Length, CY + Offset, Muted, Scale);
        }
        DrawRect(Gold, CX - 1.5f * Scale, CY - 1.5f * Scale, 3.f * Scale, 3.f * Scale);
        DrawText(TEXT("OPTICAL SIGHT"), Gold,
            CX - 58.f * Scale, CY + ScopeRadius + 12.f * Scale, nullptr, 0.82f * Scale);
    }
}

ASteelFrontMode::ASteelFrontMode()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.bStartWithTickEnabled = true;
    DefaultPawnClass = nullptr;
    HUDClass = ASteelFrontHud::StaticClass();
}

void ASteelFrontMode::StartPlay()
{
    Super::StartPlay();
    UWorld* World = GetWorld();
    APlayerController* Player = World ? World->GetFirstPlayerController() : nullptr;
    SteelFront::FSlice Slice;
    if (!World || !Player || !SteelFront::LoadSlice(Slice))
    {
        UE_LOG(LogTemp, Error, TEXT("Steel Front could not open Content/Prototype/Normandy.sfbin"));
        return;
    }
    bBattle=FParse::Param(FCommandLine::Get(),TEXT("SFBattle"));
    FString MapId=TEXT("normandy"),TankId=TEXT("sherman");FParse::Value(FCommandLine::Get(),TEXT("SFMap="),MapId);FParse::Value(FCommandLine::Get(),TEXT("SFTank="),TankId);FParse::Value(FCommandLine::Get(),TEXT("SFWeather="),Weather);
    auto* Environment=World->SpawnActor<AActor>();if(!Environment)return;
    auto* Root=NewObject<USceneComponent>(Environment,TEXT("Battlefield"));Environment->AddInstanceComponent(Root);Environment->SetRootComponent(Root);Root->SetMobility(EComponentMobility::Static);Root->RegisterComponent();
    FVector SpawnPoint=Slice.Spawn,EnemyPoint=-Slice.Spawn;FRotator Rotation(0,Slice.Heading,0);
    SteelFront::FWebAsset Map;bool bWebMap=MapId!=TEXT("normandy")&&SteelFront::ReadWebAsset(MapId,true,Map);
    if(bWebMap){const TCHAR* GroundMaterial=MapId==TEXT("desert")?TEXT("WebGroundDesert"):MapId==TEXT("forest")?TEXT("WebGroundForest"):TEXT("WebGroundVillage");UMeshComponent* Ground=SteelFront::CreateWebStaticPart(*Environment,Root,MapId,TEXT("Terrain"),3,GroundMaterial);
        if(!Ground) Ground=SteelFront::CreateWebPart(*Environment,Root,Map.Parts[0],1,GroundMaterial);if(!Ground)return;
        if(Weather==TEXT("wet") && Ground->GetMaterial(0))
        {
            if(auto* MID=UMaterialInstanceDynamic::Create(Ground->GetMaterial(0),Ground))
            { Ground->SetMaterial(0,MID); MID->SetScalarParameterValue(TEXT("Wetness"),0.85f); }
        }
        const auto Chunks=SteelFront::SplitWebPartGrid(Map.Parts[1],1800.f);
        for(int32 I=0; I<Chunks.Num(); ++I) {
            const FString Name=FString::Printf(TEXT("BuildingChunk_%03d"),I);
            UPrimitiveComponent* Chunk=SteelFront::CreateWebStaticPart(*Environment,Root,MapId,*Name,4);
            if(!Chunk) Chunk=SteelFront::CreateWebPart(*Environment,Root,Chunks[I],2);
            if(Chunk) Chunk->ComponentTags.Add(TEXT("SFDestructible"));
        }
        SteelFront::CreateWebPart(*Environment,Root,Map.Parts[2],0,TEXT("NormandyWater"));SpawnPoint=FVector(Map.Meta[0],Map.Meta[1],Map.Meta[2]);Rotation=FRotator(0,Map.Meta[3],0);PlayBoundary=Map.Meta[4]-500;EnemyPoint=FVector(Map.Meta[5],Map.Meta[6],Map.Meta[7]);BattleMapName=MapId.ToUpper();}
    else {if(MapId!=TEXT("normandy"))UE_LOG(LogTemp,Warning,TEXT("Web map %s unavailable; original Normandy retained"),*MapId);
      for(const auto Index:{SteelFront::Terrain,SteelFront::Buildings,SteelFront::Water,SteelFront::Foliage,SteelFront::Walls,SteelFront::Decks,SteelFront::Pebbles,SteelFront::Horizon})if(!AddSection(*Environment,Root,Slice.Sections[Index],Index))return;
      if(auto* Grass=AddInstances(*Environment,Root,SteelFront::Grass,true))Grass->AddInstances(Slice.GrassTransforms,false);else return;
      EnemyPoint=SpawnPoint+Rotation.Vector()*16500;EnemyPoint.X=FMath::Clamp(EnemyPoint.X,-PlayBoundary+2200,PlayBoundary-2200);EnemyPoint.Y=FMath::Clamp(EnemyPoint.Y,-PlayBoundary+2200,PlayBoundary-2200);
    }
    if(bWebMap) AddWebBattlefieldDetails(*Environment,*Root,MapId,SpawnPoint,EnemyPoint,PlayBoundary);
    AddLighting(*World, bWebMap ? MapId : FString(TEXT("normandy")), Weather);
    SteelFront::FWebSpec Spec;SteelFront::FWebAsset Vehicle;bool bUseWebStats=false;const auto Catalog=SteelFront::ReadWebCatalog();
    const auto* Found=Catalog.FindByPredicate([&](const auto& S){return S.Id==TankId;});const SteelFront::FWebAsset* VehicleAsset=nullptr;
    if(Found&&(bBattle||TankId!=TEXT("sherman")||MapId!=TEXT("normandy"))&&SteelFront::ReadWebAsset(TankId,false,Vehicle)){Spec=*Found;VehicleAsset=&Vehicle;bUseWebStats=true;}
    else if(TankId==TEXT("sherman")&&Found&&bBattle){Spec=*Found;bUseWebStats=true;}
    else if(TankId!=TEXT("sherman"))UE_LOG(LogTemp,Warning,TEXT("Vehicle %s not imported. Using original Sherman."),*TankId);
    auto* Tank=CreateVehicle(Slice,VehicleAsset,Spec,SpawnPoint,Rotation,false,0,bUseWebStats);if(!Tank)return;
    if(bBattle){BattleUnits.Add(Tank);SpawnTeams(Slice,Catalog,Spec,SpawnPoint,EnemyPoint,Rotation);}
    else {AddFiringLane(*Environment,*Root,SpawnPoint,Rotation);CreateTargets(SpawnPoint,Rotation);}
    Player->Possess(Tank);Player->SetControlRotation(FRotator(-7,Rotation.Yaw,0));Player->SetInputMode(FInputModeGameOnly());
}
ASteelFrontTank* ASteelFrontMode::CreateVehicle(const SteelFront::FSlice& Slice,const SteelFront::FWebAsset* Asset,const SteelFront::FWebSpec& Spec,const FVector& Spawn,const FRotator& Rotation,bool bBot,int32 Team,bool bUseWebStats){
    FActorSpawnParameters P;P.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    auto* Tank=GetWorld()->SpawnActor<ASteelFrontTank>(Spawn,Rotation,P);if(!Tank)return nullptr;
    if(Asset){
        auto Part = [&](USceneComponent* Parent, int32 Index, const TCHAR* Name)->UMeshComponent* {
            if (auto* Static=SteelFront::CreateWebStaticPart(*Tank,Parent,Spec.Id,Name)) return Static;
            return SteelFront::CreateWebPart(*Tank,Parent,Asset->Parts[Index]);
        };
        UMeshComponent* HullPart=Part(Tank->Hull,0,TEXT("Hull"));
        UMeshComponent* GunPart=Part(Tank->Gun,2,TEXT("Gun"));
        if(!HullPart || !GunPart){
            Tank->Destroy();return nullptr;
        }
        // Casemate vehicles may legitimately have an empty turret mesh.
        UMeshComponent* TurretPart=Part(Tank->Turret,1,TEXT("Turret"));
        // SFV2 assets carry a separate continuous tread belt. Older SFV1 assets
        // remain loadable and fall back to the vertex-colour track mask in the hull.
        UMeshComponent* TrackPart=Part(Tank->Hull,3,TEXT("Track"));
        Tank->SetWebTrackBelt(TrackPart);
        const auto& M=Asset->Meta;
        Tank->Turret->SetRelativeLocation(FVector(M[0],M[1],M[2]));
        Tank->SetGunMount(FVector(M[3],M[4],M[5]));
        Tank->Muzzle->SetRelativeLocation(FVector(M[6],M[7],M[8]));

        // Per-vehicle material instances are baked by BuildWebFleetMaterials.py.
        // They restore the source camouflage palette and add tangent-space surface
        // detail, roughness/metalness variation and a separate running-gear texture mask.
        const FString ObjectPath=FString::Printf(TEXT("/Game/Prototype/Quality/Materials/WebFleet/MI_WebFleet_%s.MI_WebFleet_%s"),*Spec.Id,*Spec.Id);
        UMaterialInterface* VehicleMaterial=LoadObject<UMaterialInterface>(nullptr,*ObjectPath,nullptr,LOAD_NoWarn);
        if(VehicleMaterial){
            auto MakeMID=[&](UMeshComponent* Part)->UMaterialInstanceDynamic*{
                if(!Part)return nullptr;
                UMaterialInstanceDynamic* MID=UMaterialInstanceDynamic::Create(VehicleMaterial,Part);
                if(MID){Part->SetMaterial(0,MID);MID->SetScalarParameterValue(TEXT("TrackScrollLeft"),0.0f);MID->SetScalarParameterValue(TEXT("TrackScrollRight"),0.0f);}
                return MID;
            };
            Tank->WebHullMaterial=MakeMID(HullPart);
            Tank->WebTurretMaterial=MakeMID(TurretPart);
            Tank->WebGunMaterial=MakeMID(GunPart);
            if (Tank->WebHullMaterial) Tank->WebHullMaterial->SetScalarParameterValue(TEXT("DustAmount"), 0.0f);
            if (Tank->WebTurretMaterial) Tank->WebTurretMaterial->SetScalarParameterValue(TEXT("DustAmount"), 0.0f);
            if (Tank->WebGunMaterial) Tank->WebGunMaterial->SetScalarParameterValue(TEXT("DustAmount"), 0.0f);
            if(TrackPart){
                UMaterialInterface* TrackMaster=LoadObject<UMaterialInterface>(nullptr,
                    TEXT("/Game/Prototype/Quality/Materials/M_WebFleet_Track.M_WebFleet_Track"),nullptr,LOAD_NoWarn);
                if(TrackMaster){
                    Tank->WebTrackMaterial=UMaterialInstanceDynamic::Create(TrackMaster,TrackPart);
                    if(Tank->WebTrackMaterial){
                        TrackPart->SetMaterial(0,Tank->WebTrackMaterial);
                        Tank->WebTrackMaterial->SetScalarParameterValue(TEXT("TrackScrollLeft"),0.0f);Tank->WebTrackMaterial->SetScalarParameterValue(TEXT("TrackScrollRight"),0.0f);
                    }
                }
            }
        }else{
            UE_LOG(LogTemp,Warning,TEXT("Vehicle PBR material missing for %s. Run Build-WebFleetMaterials.cmd in UE5.7."),*Spec.Id);
        }
        // Geometry must be attached even if the editor material pass failed.
        if (Asset->Wheels.IsEmpty() || !Tank->SetupWebRunningGear(Asset->Wheels, VehicleMaterial, !Spec.bWheeled))
        {
            UE_LOG(LogTemp,Error,TEXT("Could not assemble wheel rig for %s. Rebuild the .sfgear sidecar."),*Spec.Id);
            Tank->Destroy(); return nullptr;
        }
    }
    else {if(!AddSection(*Tank,Tank->Hull,Slice.Sections[SteelFront::Hull],SteelFront::Hull)||!AddSection(*Tank,Tank->Turret,Slice.Sections[SteelFront::Turret],SteelFront::Turret)||!AddSection(*Tank,Tank->Gun,Slice.Sections[SteelFront::Gun],SteelFront::Gun)||!Tank->SetupRunningGear(Slice.RunningGear)){Tank->Destroy();return nullptr;}Tank->Turret->SetRelativeLocation(Slice.TurretMount);Tank->SetGunMount(Slice.GunMount);Tank->Muzzle->SetRelativeLocation(FVector(Slice.BarrelLength,0,0));}
    Tank->ConfigureCombat(Spec,bBot,Team,PlayBoundary,bUseWebStats);
    const float Wetness=Weather==TEXT("wet")?0.85f:0.0f;
    UMaterialInstanceDynamic* SurfaceMaterials[]={Tank->WebHullMaterial.Get(),Tank->WebTurretMaterial.Get(),Tank->WebGunMaterial.Get(),Tank->WebWheelMaterial.Get()};
    for (auto* SurfaceMaterial:SurfaceMaterials) if (SurfaceMaterial) SurfaceMaterial->SetScalarParameterValue(TEXT("Wetness"),Wetness);
    Tank->SetBattleMode(bBattle);return Tank;
}
void ASteelFrontMode::SpawnTeams(const SteelFront::FSlice& Slice,
    const TArray<SteelFront::FWebSpec>& Catalog, const SteelFront::FWebSpec& PlayerSpec,
    const FVector& Spawn, const FVector& Opponent, const FRotator& Rotation)
{
    TArray<const SteelFront::FWebSpec*> Candidates;
    const int32 MinTier = FMath::Max(1, PlayerSpec.Tier - 1);
    const int32 MaxTier = FMath::Min(4, PlayerSpec.Tier + 1);
    const FString FleetDirectory = FPaths::Combine(FPaths::ProjectContentDir(), TEXT("Prototype/WebFleet"));

    for (const SteelFront::FWebSpec& Candidate : Catalog)
    {
        if (Candidate.Tier < MinTier || Candidate.Tier > MaxTier) continue;
        const bool bOriginalSherman = Candidate.Id == TEXT("sherman");
        const FString AssetPath = FPaths::Combine(FleetDirectory, Candidate.Id + TEXT(".sfveh"));
        if (bOriginalSherman || FPaths::FileExists(AssetPath)) Candidates.Add(&Candidate);
    }

    // If the selected tier has too few deployable vehicles, widen the pool rather than
    // silently spawning fourteen copies of the player's vehicle.
    if (Candidates.Num() < 4)
    {
        Candidates.Reset();
        for (const SteelFront::FWebSpec& Candidate : Catalog)
        {
            const bool bOriginalSherman = Candidate.Id == TEXT("sherman");
            const FString AssetPath = FPaths::Combine(FleetDirectory, Candidate.Id + TEXT(".sfveh"));
            if (bOriginalSherman || FPaths::FileExists(AssetPath)) Candidates.Add(&Candidate);
        }
    }
    if (Candidates.IsEmpty())
    {
        UE_LOG(LogTemp, Warning, TEXT("No imported web fleet assets found; team battle cannot fill AI roster."));
        return;
    }

    const FVector Right = FRotationMatrix(Rotation).GetUnitAxis(EAxis::Y);
    const FVector Forward = Rotation.Vector();
    for (int32 Team = 0; Team < 2; ++Team)
    {
        const FVector Base = Team ? Opponent : Spawn;
        const int32 FirstSlot = Team ? 0 : 1; // Player occupies Blue slot zero.
        for (int32 Slot = FirstSlot; Slot < 7; ++Slot)
        {
            const int32 RosterIndex = (Slot * 3 + Team * 5 + PlayerSpec.Tier * 2) % Candidates.Num();
            const SteelFront::FWebSpec& BotSpec = *Candidates[RosterIndex];
            SteelFront::FWebAsset BotAsset;
            const SteelFront::FWebAsset* BotAssetPtr = nullptr;
            if (BotSpec.Id != TEXT("sherman") || bBattle)
            {
                if (!SteelFront::ReadWebAsset(BotSpec.Id, false, BotAsset))
                {
                    UE_LOG(LogTemp, Warning, TEXT("Skipping bot vehicle %s: imported geometry failed validation."), *BotSpec.Id);
                    continue;
                }
                BotAssetPtr = &BotAsset;
            }

            bool bSpawned = false;
            for (int32 Attempt = 0; Attempt < 30 && !bSpawned; ++Attempt)
            {
                const double Side = (Slot % 3 - 1) * 1100.0 + ((Attempt % 5) - 2) * 350.0;
                const double Along = (Slot / 3 + 1) * -1050.0 - (Attempt / 5) * 650.0;
                FVector Point = Base + Right * Side + Forward * (Team ? -Along : Along);
                Point.X = FMath::Clamp(Point.X, -PlayBoundary + 600, PlayBoundary - 600);
                Point.Y = FMath::Clamp(Point.Y, -PlayBoundary + 600, PlayBoundary - 600);
                FHitResult GroundHit;
                FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontSpawn), true);
                if (!GetWorld()->LineTraceSingleByChannel(GroundHit, Point + FVector(0, 0, 12000),
                    Point - FVector(0, 0, 12000), GroundChannel, Query)) continue;
                Point.Z = GroundHit.ImpactPoint.Z + RideHeight;

                const FVector Extent(
                    BotSpec.Length * 0.5,
                    BotSpec.Width * 0.5,
                    FMath::Min(75.0, BotSpec.Height * 0.40));
                if (GetWorld()->OverlapBlockingTestByChannel(Point, FQuat::Identity, ECC_Pawn,
                    FCollisionShape::MakeBox(Extent), Query)) continue;

                if (ASteelFrontTank* Bot = CreateVehicle(Slice, BotAssetPtr, BotSpec, Point,
                    Team ? FRotator(0, Rotation.Yaw + 180, 0) : Rotation, true, Team, true))
                {
                    BattleUnits.Add(Bot);
                    bSpawned = true;
                }
            }
        }
    }
}
int32 ASteelFrontMode::AliveOnTeam(int32 Team) const {int32 N=0;for(const auto& U:BattleUnits)if(IsValid(U.Get())&&U->IsAlive()&&U->GetTeam()==Team)++N;return N;}
bool ASteelFrontMode::IsMatchActive() const {const auto* PC=GetWorld()->GetFirstPlayerController();const auto* Tank=PC?Cast<ASteelFrontTank>(PC->GetPawn()):nullptr;return bBattle&&Tank&&Tank->IsPracticing()&&BattleTime>0&&AliveOnTeam(0)>0&&AliveOnTeam(1)>0;}

void ASteelFrontMode::CreateTargets(const FVector& Spawn, const FRotator& Rotation)
{
    auto* Cube = LoadObject<UStaticMesh>(nullptr, CubePath);
    auto* Stand = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Prototype/Quality/Materials/M_Stand.M_Stand"), nullptr, LOAD_NoWarn);
    auto* Marker = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Prototype/Quality/Materials/M_Target.M_Target"), nullptr, LOAD_NoWarn);
    if (!Cube) return;
    const FVector Forward = Rotation.Vector(), Right = FRotationMatrix(Rotation).GetUnitAxis(EAxis::Y);
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(SteelFrontTargetSites), true);
    constexpr double Distances[] = {1850, 2610, 3370, 4130, 4890, 5650, 7700, 10400};
    for (int32 Slot = 0; Slot < UE_ARRAY_COUNT(Distances); ++Slot)
    {
        const double PreferredSide = (Slot % 2 == 0 ? -1.0 : 1.0) * (320.0 + (Slot / 2) * 440.0);
        for (int32 Attempt = 0; Attempt < 22; ++Attempt)
        {
            const double Distance = Distances[Slot] + (Attempt % 3) * 115.0;
            const double Side = PreferredSide + ((Attempt + 1) / 2) * (Attempt % 2 == 1 ? 420.0 : -420.0);
            FVector Point = Spawn + Forward * Distance + Right * Side;
            double Elevation;
            if (!GroundAt(*GetWorld(), Point + FVector(0, 0, 400), nullptr, Elevation)) continue;
            Point.Z = Elevation + 151;
            FHitResult Obstruction;
            const FVector Eye = Spawn + FVector(0, 0, 245);
            if (GetWorld()->LineTraceSingleByChannel(Obstruction, Eye, Point, ECC_Visibility, Query)) continue;
            if (FVector::DistSquared2D(Spawn, Point) < FMath::Square(1200.0)) continue;

            auto* Target = GetWorld()->SpawnActor<AActor>();
            if (!Target) break;
            auto* Root = NewObject<USceneComponent>(Target, TEXT("TargetRoot"));
            Target->AddInstanceComponent(Root);
            Target->SetRootComponent(Root);
            Root->SetMobility(EComponentMobility::Movable);
            Root->RegisterComponent();
            Target->SetActorLocationAndRotation(Point, Rotation);

            // Keep the support rigid while the plate rotates around its lower hinge.
            auto* Leg = AddShape(*Target, Root, Cube, Stand);
            Leg->SetRelativeLocation(FVector(20, 0, -82));
            Leg->SetRelativeScale3D(FVector(0.26, 0.25, 1.64));

            auto* Pivot = NewObject<USceneComponent>(Target, TEXT("TargetHinge"));
            Target->AddInstanceComponent(Pivot);
            Pivot->SetupAttachment(Root);
            Pivot->SetRelativeLocation(FVector(0, 0, -67.5));
            Pivot->RegisterComponent();

            auto* Plate = AddShape(*Target, Pivot, Cube, Marker);
            Plate->SetRelativeLocation(FVector(0, 0, 67.5));
            Plate->SetRelativeScale3D(FVector(0.20, 1.45, 1.35));
            Plate->SetCollisionProfileName(TEXT("BlockAll"));

            Targets.Add(Plate);
            TargetPivots.Add(Pivot);
            TargetFallTimes.Add(0.0f);
            TargetFalling.Add(false);
            break;
        }
    }
}

void ASteelFrontMode::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    const float Step = FMath::Min(DeltaSeconds, 0.05f);
    if(IsMatchActive())BattleTime=FMath::Max(0.0,BattleTime-Step);
    for (int32 Index = 0; Index < Targets.Num(); ++Index)
    {
        if (!TargetFalling.IsValidIndex(Index) || !TargetFalling[Index]) continue;
        if (!TargetFallTimes.IsValidIndex(Index) || !TargetPivots.IsValidIndex(Index) || !TargetPivots[Index]) continue;

        TargetFallTimes[Index] += Step;
        const float Progress = FMath::Clamp(TargetFallTimes[Index] / 0.52f, 0.0f, 1.0f);
        const float EaseOut = 1.0f - FMath::Pow(1.0f - Progress, 3.0f);
        const float Bounce = FMath::Sin(Progress * UE_DOUBLE_PI * 1.5) * 3.2f * (1.0f - Progress);
        TargetPivots[Index]->SetRelativeRotation(FRotator(-88.0f * EaseOut + Bounce, 0, 0));
        if (Progress >= 1.0f) TargetFalling[Index] = false;
    }
}

void ASteelFrontMode::RegisterHit(UPrimitiveComponent* Component)
{
    for (int32 Index = 0; Index < Targets.Num(); ++Index)
    {
        UStaticMeshComponent* Target = Targets[Index];
        if (Target != Component || Target->GetCollisionEnabled() == ECollisionEnabled::NoCollision) continue;
        Target->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        if (TargetFalling.IsValidIndex(Index) && TargetFallTimes.IsValidIndex(Index))
        {
            TargetFalling[Index] = true;
            TargetFallTimes[Index] = 0.0f;
        }
        ++HitCount;
        return;
    }
}

void ASteelFrontMode::ResetTargets()
{
    HitCount = 0;
    if(bBattle){BattleTime=600;for(const auto& U:BattleUnits)if(IsValid(U.Get()))U->ResetCombat();}
    for (int32 Index = 0; Index < Targets.Num(); ++Index)
    {
        if (Targets[Index])
        {
            Targets[Index]->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
            Targets[Index]->SetHiddenInGame(false);
        }
        if (TargetPivots.IsValidIndex(Index) && TargetPivots[Index])
            TargetPivots[Index]->SetRelativeRotation(FRotator::ZeroRotator);
        if (TargetFalling.IsValidIndex(Index)) TargetFalling[Index] = false;
        if (TargetFallTimes.IsValidIndex(Index)) TargetFallTimes[Index] = 0.0f;
    }
}
