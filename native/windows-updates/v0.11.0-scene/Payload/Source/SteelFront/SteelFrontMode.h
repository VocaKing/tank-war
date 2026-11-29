#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "SteelFrontSlice.h"
#include "SteelFrontWeb.h"
#include "SteelFrontMode.generated.h"

class UBoxComponent;
class UCameraComponent;
class UInputComponent;
class UInstancedStaticMeshComponent;
class UHierarchicalInstancedStaticMeshComponent;
class UPhysicsConstraintComponent;
class UDecalComponent;
class UPrimitiveComponent;
class USceneComponent;
class USpringArmComponent;
class UStaticMeshComponent;
class UMaterialInstanceDynamic;
class UMaterialInterface;

namespace SteelFront
{
struct FPracticeRound
{
    FVector Position;
    FVector Velocity;
    TWeakObjectPtr<AActor> Tracer;
    double Lifetime;
    bool bHighExplosive;
    FWebShell Shell;
    double Distance=0;
};
}

UCLASS()
class ASteelFrontTank : public APawn
{
    GENERATED_BODY()

public:
    ASteelFrontTank();
    void Tick(float DeltaSeconds) override;
    void SetupPlayerInputComponent(UInputComponent* Input) override;
    bool IsPracticing() const { return bStarted; }
    bool IsScoped() const { return bScoped; }
    bool IsHighExplosiveSelected() const { return bHighExplosive; }
    double SpeedKmh() const { return FMath::Abs(Speed) * 0.036; }
    double DispersionRadians() const { return FMath::Atan(FMath::Lerp(Spec.MinSpread, Spec.MaxSpread, Dispersion) / 100.0); }
    bool IsReloading() const { return Reload > 0.0; }
    bool IsAutoBraking() const { return !bAirborne && AutoBrake > 0.0 && FMath::Abs(Speed) > 1.0; }
    double ReloadProgress() const { return 1.0 - Reload / ReloadDuration; }
    double AimDistanceMetres() const { return AimDistance * 0.01; }
    FVector GetAimImpact() const { return AimImpact; }
    void SetGunMount(const FVector& Mount);
    bool SetupRunningGear(const SteelFront::FRunningGear& Gear);
    bool SetupWebRunningGear(const TArray<SteelFront::FWebWheel>& Wheels, UMaterialInterface* Material, bool bTrackedVehicle);
    void ConfigureCombat(const SteelFront::FWebSpec& InSpec, bool InBot, int32 InTeam, double InBoundary, bool bUseWebStats);
    void ReceiveBattleHit(const FHitResult& Hit, const SteelFront::FWebShell& Shell, const FVector& Direction, double Distance, int32 SourceTeam);
    void ResetCombat();
    void RepairKit();
    bool IsAlive() const { return Health > 0; }
    bool IsBot() const { return bBot; }
    int32 GetTeam() const { return Team; }
    double GetHealth() const { return Health; }
    double GetMaxHealth() const { return Spec.HP; }
    FString VehicleName() const { return Spec.Name; }
    FString AmmoLabel() const;
    FString ModuleLabel() const;
    int32 RepairsLeft() const { return RepairCharges; }
    double GetRepairCooldown() const { return RepairCooldown; }
    void SetBattleMode(bool Enabled);
    void SetWebTrackBelt(UPrimitiveComponent* Belt) { WebTrackBelt = Belt; }

    UPROPERTY()
    TObjectPtr<USceneComponent> Hull;

    UPROPERTY()
    TObjectPtr<USceneComponent> Turret;

    UPROPERTY()
    TObjectPtr<USceneComponent> Gun;

    UPROPERTY()
    TObjectPtr<USceneComponent> Muzzle;

    // Runtime material instances keep per-vehicle camo and track-scroll state alive.
    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> WebHullMaterial;

    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> WebTrackMaterial;

    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> WebWheelMaterial;

    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> WebTurretMaterial;

    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> WebGunMaterial;

private:
    void SetThrottle(float Value) { Throttle = Value; }
    void SetSteer(float Value) { Steer = Value; }
    void PressBrake() { bBraking = true; }
    void ReleaseBrake() { bBraking = false; }
    void LookYaw(float Value);
    void LookPitch(float Value);
    void Drive(double Step);
    void UpdateRunningGear(double Travel, double TurnArc);
    void UpdateWebRunningGear(double Travel, double TurnArc, double Step);
    void RebuildWebTrackPaths();
    void UpdateWebTrackLinks();
    void SetupChaosSuspension();
    void UpdateChaosDrive(double Step);
    void UpdateTrackRuts(double Distance);
    void UpdateAim(double Step);
    void UpdateRounds(double Step);
    void UpdateTrackDust(double Step);
    void ResolveImpact(const FHitResult& Hit, bool bExplosive, const SteelFront::FWebShell& Shell, const FVector& Direction, double Distance);
    void UpdateBot(double Step);
    double ShotSpeed() const;
    SteelFront::FWebShell ShotShell() const;
    double ShotLife() const;
    void SelectShell(int32 Index);
    void Fire();
    void SelectAP() { SelectShell(0); }
    void SelectHE() { SelectShell(1); }
    void SelectThird() { SelectShell(2); }
    void ToggleScope();
    void ReleaseMouse();
    void StartPractice();
    void ResetTargets();

    UPROPERTY()
    TObjectPtr<UBoxComponent> Collision;

    UPROPERTY()
    TObjectPtr<UBoxComponent> TurretHitbox;

    UPROPERTY()
    TObjectPtr<USpringArmComponent> Arm;

    UPROPERTY()
    TObjectPtr<UCameraComponent> Camera;

    UPROPERTY()
    TObjectPtr<UInstancedStaticMeshComponent> RoadWheels;

    UPROPERTY()
    TObjectPtr<UInstancedStaticMeshComponent> Sprockets;

    UPROPERTY()
    TObjectPtr<UInstancedStaticMeshComponent> TrackLinks;

    UPROPERTY()
    TObjectPtr<UInstancedStaticMeshComponent> WebTrackLinks;

    UPROPERTY()
    TObjectPtr<UPrimitiveComponent> WebTrackBelt;
    FVector PreviousPhysicsLocation = FVector::ZeroVector;
    double PreviousPhysicsYaw = 0.0;
    int32 WebLinksPerSide[2] = {0,0};
    double WebTrackLateral[2] = {0.0,0.0};
    TArray<int32> SuspensionIndices;

    TArray<TWeakObjectPtr<UDecalComponent>> RutDecals;
    TArray<FVector2D> WebTrackLoops[2];
    TArray<double> WebTrackArc[2];
    TArray<double> WebTrackPathOffsets;
    TArray<FTransform> WebTrackTransforms;
    double WebTrackLastTravel[2] = {0.0, 0.0};
    bool bWebTrackDetail = false;
    double WebTrackLinkPitch = 18.0;
    double WebTrackWidth = 38.0;
    double RutDistanceAccumulator = 0.0;
    bool bChaosPhysicsEnabled = false;

    SteelFront::FRunningGear RunningGear;
    TArray<FTransform> GearTransforms;
    TArray<double> WheelOffsets;
    UPROPERTY()
    TArray<TObjectPtr<USceneComponent>> WebWheelPivots;
    TArray<FVector> WebWheelBaseLocations;
    TArray<float> WebWheelRadii;
    TArray<int32> WebWheelSides;
    TArray<double> WebWheelOffsets;
    TArray<double> WebWheelVelocities;
    TArray<double> WebWheelTargetOffsets;
    double WebWheelTraceTimer=0.0;
    double SurfaceDust=0.0;
    double SurfaceUpdateTimer=0.0;
    TArray<SteelFront::FPracticeRound> Rounds;
    TArray<TWeakObjectPtr<AActor>> ImpactEffects;
    TArray<TWeakObjectPtr<AActor>> DustEffects;
    double TrackTravel[2] = {0.0, 0.0};
    FVector GunMount = FVector::ZeroVector;
    FVector AimImpact = FVector::ZeroVector;
    float Throttle = 0;
    float Steer = 0;
    double Speed = 0;
    double AutoBrake = 0;
    double VerticalSpeed = 0;
    double LastSupport = 0;
    double Pitch = 0;
    double Roll = 0;
    double Dispersion = 0;
    double AimDistance = 0;
    double ReloadDuration = 1.15;
    SteelFront::FWebSpec Spec;
    FTransform InitialTransform;
    TArray<int32> AmmoCounts;
    int32 SelectedShell=0, Team=0, RepairCharges=2;
    double Health=900, RepairCooldown=0, PlayBoundary=23400, EngineSoundTimer=0;
    bool bBot=false,bBattle=false,bEngineDamaged=false,bTrackDamaged=false,bGunDamaged=false,bWebStats=false;
    double Reload = 0;
    double Recoil = 0;
    double CameraKick = 0;
    double CameraRollKick = 0;
    double DustTimer = 0;
    bool bHasSupport = false;
    bool bAirborne = false;
    bool bBraking = false;
    bool bScoped = false;
    bool bStarted = false;
    bool bHighExplosive = false;
};

UCLASS()
class ASteelFrontHud : public AHUD
{
    GENERATED_BODY()

public:
    void DrawHUD() override;
};

UCLASS()
class ASteelFrontMode : public AGameModeBase
{
    GENERATED_BODY()

public:
    ASteelFrontMode();
    void StartPlay() override;
    void Tick(float DeltaSeconds) override;
    void RegisterHit(UPrimitiveComponent* Component);
    void ResetTargets();
    int32 Hits() const { return HitCount; }
    int32 TotalTargets() const { return Targets.Num(); }
    bool IsBattle() const { return bBattle; }
    bool IsMatchActive() const;
    int32 AliveOnTeam(int32 Team) const;
    double RemainingTime() const { return BattleTime; }
    double MapHalf() const { return PlayBoundary; }
    FString MapTitle() const { return BattleMapName; }
    const TArray<TObjectPtr<ASteelFrontTank>>& Units() const { return BattleUnits; }

private:
    void CreateTargets(const FVector& Spawn, const FRotator& Rotation);
    ASteelFrontTank* CreateVehicle(const SteelFront::FSlice& Slice, const SteelFront::FWebAsset* Asset,
        const SteelFront::FWebSpec& Spec, const FVector& Spawn, const FRotator& Rotation, bool bBot, int32 Team, bool bUseWebStats);
    void SpawnTeams(const SteelFront::FSlice& Slice, const TArray<SteelFront::FWebSpec>& Catalog,
        const SteelFront::FWebSpec& PlayerSpec, const FVector& Spawn, const FVector& Opponent,
        const FRotator& Rotation);
    UPROPERTY() TArray<TObjectPtr<ASteelFrontTank>> BattleUnits;
    bool bBattle=false;
    double BattleTime=600, PlayBoundary=23400;
    FString BattleMapName=TEXT("NORMANDY");
    FString Weather=TEXT("clear");

    UPROPERTY()
    TArray<TObjectPtr<UStaticMeshComponent>> Targets;

    UPROPERTY()
    TArray<TObjectPtr<USceneComponent>> TargetPivots;

    TArray<float> TargetFallTimes;
    TArray<bool> TargetFalling;
    int32 HitCount = 0;
};
