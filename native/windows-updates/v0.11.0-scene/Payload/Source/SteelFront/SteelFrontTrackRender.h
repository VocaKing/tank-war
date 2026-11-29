#pragma once

#include <cmath>

namespace SteelFront::TrackRender
{
// Work in centimetres to match the imported wheel rig and material phase.
inline constexpr double SuspensionTolerance = 0.8;
inline constexpr double PhaseTolerance = 0.45;

inline bool NeedsUpdate(double Current, double Last, double Tolerance)
{
    return std::abs(Current - Last) >= Tolerance;
}

inline bool UseLinks(double DistanceSquared, double Zoom, bool bWasDetail)
{
    const double Range = (bWasDetail ? 17500.0 : 16000.0) * Zoom;
    return DistanceSquared < Range * Range;
}

inline double WrappedDistance(double Distance, double Length)
{
    const double Offset = std::fmod(Distance, Length);
    return Offset < 0.0 ? Offset + Length : Offset;
}
}
