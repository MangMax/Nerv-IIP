# Script-Governance:
#   Category: library
#   SideEffects:
#     - Computes determinism findings from caller-supplied C# source text
#   Writes:
#     - None
#   Cleanup:
#     - None
#   Requires:
#     - PowerShell 7

function Get-LineTextSha256 {
    param(
        [Parameter(Mandatory)]
        [string] $LineText
    )

    $bytes = [System.Text.Encoding]::UTF8.GetBytes($LineText.Trim())
    $hash = [System.Security.Cryptography.SHA256]::HashData($bytes)
    return [System.Convert]::ToHexString($hash).ToLowerInvariant()
}

function Get-CSharpSanitizedText {
    param(
        [Parameter(Mandatory)]
        [AllowEmptyString()]
        [string] $Text,

        [switch] $PreserveStringContent
    )

    $characters = $Text.ToCharArray()
    $length = $characters.Length
    $tokenStarts = [char[]]@('/', "'", '"')
    $lineBreaks = [char[]]"`r`n"
    $index = 0

    while ($index -lt $length) {
        $index = $Text.IndexOfAny($tokenStarts, $index)
        if ($index -lt 0) { break }
        $character = $characters[$index]
        $next = if ($index + 1 -lt $length) { $characters[$index + 1] } else { [char] 0 }

        if ([string]::Equals([string]($character), [string]('/'), [StringComparison]::Ordinal) -and [string]::Equals([string]($next), [string]('/'), [StringComparison]::Ordinal)) {
            $end = $Text.IndexOfAny($lineBreaks, $index)
            if ($end -lt 0) { $end = $length }
            [Array]::Fill($characters, [char]' ', $index, $end - $index)
            $index = $end
            continue
        }

        if ([string]::Equals([string]($character), [string]('/'), [StringComparison]::Ordinal) -and [string]::Equals([string]($next), [string]('*'), [StringComparison]::Ordinal)) {
            $characters[$index] = ' '
            $characters[$index + 1] = ' '
            $index += 2
            while ($index -lt $length) {
                if ($index + 1 -lt $length -and [string]::Equals([string]($characters[$index]), [string]('*'), [StringComparison]::Ordinal) -and [string]::Equals([string]($characters[$index + 1]), [string]('/'), [StringComparison]::Ordinal)) {
                    $characters[$index] = ' '
                    $characters[$index + 1] = ' '
                    $index += 2
                    break
                }
                if ((-not [string]::Equals([string]($characters[$index]), [string]("`r"), [StringComparison]::Ordinal)) -and (-not [string]::Equals([string]($characters[$index]), [string]("`n"), [StringComparison]::Ordinal))) {
                    $characters[$index] = ' '
                }
                $index++
            }
            continue
        }

        if ([string]::Equals([string]($character), [string]("'"), [StringComparison]::Ordinal)) {
            $characters[$index] = ' '
            $index++
            while ($index -lt $length) {
                $current = $characters[$index]
                if ((-not [string]::Equals([string]($current), [string]("`r"), [StringComparison]::Ordinal)) -and (-not [string]::Equals([string]($current), [string]("`n"), [StringComparison]::Ordinal))) {
                    $characters[$index] = ' '
                }
                if ([string]::Equals([string]($current), [string]('\'), [StringComparison]::Ordinal) -and $index + 1 -lt $length) {
                    $index++
                    if ((-not [string]::Equals([string]($characters[$index]), [string]("`r"), [StringComparison]::Ordinal)) -and (-not [string]::Equals([string]($characters[$index]), [string]("`n"), [StringComparison]::Ordinal))) {
                        $characters[$index] = ' '
                    }
                }
                elseif ([string]::Equals([string]($current), [string]("'"), [StringComparison]::Ordinal)) {
                    $index++
                    break
                }
                $index++
            }
            continue
        }

        if ([string]::Equals([string]($character), [string]('"'), [StringComparison]::Ordinal)) {
            $quoteRunLength = 1
            while ($index + $quoteRunLength -lt $length -and [string]::Equals([string]($Text[$index + $quoteRunLength]), [string]('"'), [StringComparison]::Ordinal)) {
                $quoteRunLength++
            }
            $isRawString = $quoteRunLength -ge 3

            if ($isRawString) {
                $quoteCount = $quoteRunLength
                $delimiter = $Text.Substring($index, $quoteCount)
                $rawClosingIndex = $Text.IndexOf($delimiter, $index + $quoteCount, [StringComparison]::Ordinal)
                if ($rawClosingIndex -lt 0) {
                    $rawClosingIndex = $length
                }

                $rawDollarCount = 0
                $dollarIndex = $index - 1
                while ($dollarIndex -ge 0 -and [string]::Equals([string]($Text[$dollarIndex]), [string]('$'), [StringComparison]::Ordinal)) {
                    $rawDollarCount++
                    $dollarIndex--
                }

                if (-not $PreserveStringContent) {
                    [Array]::Fill($characters, [char]' ', $index - $rawDollarCount, $rawDollarCount + $quoteCount)
                }

                $rawContentIndex = $index + $quoteCount
                while ($rawContentIndex -lt $rawClosingIndex) {
                    if ($rawDollarCount -gt 0 -and [string]::Equals([string]($Text[$rawContentIndex]), [string]('{'), [StringComparison]::Ordinal)) {
                        $openingBraceRun = 1
                        while ($rawContentIndex + $openingBraceRun -lt $rawClosingIndex -and
                            [string]::Equals([string]($Text[$rawContentIndex + $openingBraceRun]), [string]('{'), [StringComparison]::Ordinal)) {
                            $openingBraceRun++
                        }

                        if ($openingBraceRun -ge $rawDollarCount -and $openingBraceRun -lt 2 * $rawDollarCount) {
                            $expressionStart = $rawContentIndex + $openingBraceRun
                            $expressionTail = $Text.Substring($expressionStart, $rawClosingIndex - $expressionStart)
                            $sanitizedExpressionTail = Get-CSharpSanitizedText -Text $expressionTail -PreserveStringContent:$PreserveStringContent

                            $expressionCloseOffset = -1
                            $closingBraceRun = 0
                            $nestedBraceDepth = 0
                            $expressionCursor = 0
                            while ($expressionCursor -lt $sanitizedExpressionTail.Length) {
                                if ([string]::Equals([string]($sanitizedExpressionTail[$expressionCursor]), [string]('{'), [StringComparison]::Ordinal)) {
                                    $nestedBraceDepth++
                                    $expressionCursor++
                                    continue
                                }
                                if ((-not [string]::Equals([string]($sanitizedExpressionTail[$expressionCursor]), [string]('}'), [StringComparison]::Ordinal))) {
                                    $expressionCursor++
                                    continue
                                }

                                $candidateClosingRun = 1
                                while ($expressionCursor + $candidateClosingRun -lt $sanitizedExpressionTail.Length -and
                                    [string]::Equals([string]($sanitizedExpressionTail[$expressionCursor + $candidateClosingRun]), [string]('}'), [StringComparison]::Ordinal)) {
                                    $candidateClosingRun++
                                }
                                $nestedClosingBraces = [Math]::Min($nestedBraceDepth, $candidateClosingRun)
                                $nestedBraceDepth -= $nestedClosingBraces
                                $remainingClosingBraces = $candidateClosingRun - $nestedClosingBraces
                                if ($nestedBraceDepth -eq 0 -and
                                    $remainingClosingBraces -ge $rawDollarCount -and
                                    $remainingClosingBraces -lt 2 * $rawDollarCount) {
                                    $expressionCloseOffset = $expressionCursor + $nestedClosingBraces
                                    $closingBraceRun = $remainingClosingBraces
                                    break
                                }
                                $expressionCursor += $candidateClosingRun
                            }

                            if ($expressionCloseOffset -ge 0) {
                                if (-not $PreserveStringContent) {
                                    [Array]::Fill($characters, [char]' ', $rawContentIndex, $openingBraceRun)
                                }

                                $expressionLength = $expressionCloseOffset
                                $expressionText = $Text.Substring($expressionStart, $expressionLength)
                                $sanitizedExpression = Get-CSharpSanitizedText -Text $expressionText -PreserveStringContent:$PreserveStringContent
                                $sanitizedExpression.CopyTo(0, $characters, $expressionStart, $expressionLength)

                                $expressionClosingIndex = $expressionStart + $expressionCloseOffset
                                if (-not $PreserveStringContent) {
                                    [Array]::Fill($characters, [char]' ', $expressionClosingIndex, $closingBraceRun)
                                }
                                $rawContentIndex = $expressionClosingIndex + $closingBraceRun
                                continue
                            }
                        }
                    }

                    if (-not $PreserveStringContent -and
                        (-not [string]::Equals([string]($Text[$rawContentIndex]), [string]("`r"), [StringComparison]::Ordinal)) -and (-not [string]::Equals([string]($Text[$rawContentIndex]), [string]("`n"), [StringComparison]::Ordinal))) {
                        $characters[$rawContentIndex] = ' '
                    }
                    $rawContentIndex++
                }

                if (-not $PreserveStringContent -and $rawClosingIndex -lt $length) {
                    [Array]::Fill($characters, [char]' ', $rawClosingIndex, $quoteCount)
                }
                $index = [Math]::Min($rawClosingIndex + $quoteCount, $length)
                continue
            }

            $isVerbatimString = ($index -gt 0 -and [string]::Equals([string]($characters[$index - 1]), [string]('@'), [StringComparison]::Ordinal)) -or
                ($index -gt 1 -and [string]::Equals([string]($characters[$index - 1]), [string]('$'), [StringComparison]::Ordinal) -and [string]::Equals([string]($characters[$index - 2]), [string]('@'), [StringComparison]::Ordinal))
            $prefixIndex = $index - 1
            if ($prefixIndex -ge 0 -and [string]::Equals([string]($characters[$prefixIndex]), [string]('@'), [StringComparison]::Ordinal)) {
                $prefixIndex--
            }
            $isInterpolatedString = $prefixIndex -ge 0 -and [string]::Equals([string]($characters[$prefixIndex]), [string]('$'), [StringComparison]::Ordinal)

            if (-not $PreserveStringContent) { $characters[$index] = ' ' }
            $index++

            while ($index -lt $length) {
                $current = $characters[$index]
                if ($isInterpolatedString -and [string]::Equals([string]($current), [string]('{'), [StringComparison]::Ordinal) -and
                    $index + 1 -lt $length -and [string]::Equals([string]($characters[$index + 1]), [string]('{'), [StringComparison]::Ordinal)) {
                    if (-not $PreserveStringContent) {
                        $characters[$index] = ' '
                        $characters[$index + 1] = ' '
                    }
                    $index += 2
                    continue
                }
                elseif ($isInterpolatedString -and [string]::Equals([string]($current), [string]('{'), [StringComparison]::Ordinal)) {
                    $expressionStart = $index + 1
                    $expressionCloseOffset = -1
                    $candidateSearchOffset = $expressionStart
                    while ($candidateSearchOffset -lt $length) {
                        $candidateClosingIndex = $Text.IndexOf('}', $candidateSearchOffset, [StringComparison]::Ordinal)
                        if ($candidateClosingIndex -lt 0) {
                            break
                        }

                        $candidateLength = $candidateClosingIndex - $expressionStart + 1
                        $candidateText = $Text.Substring($expressionStart, $candidateLength)
                        $sanitizedCandidate = Get-CSharpSanitizedText -Text $candidateText -PreserveStringContent:$PreserveStringContent

                        $nestedBraceDepth = 0
                        for ($expressionCursor = 0; $expressionCursor -lt $sanitizedCandidate.Length; $expressionCursor++) {
                            if ([string]::Equals([string]($sanitizedCandidate[$expressionCursor]), [string]('{'), [StringComparison]::Ordinal)) {
                                $nestedBraceDepth++
                                continue
                            }
                            if ((-not [string]::Equals([string]($sanitizedCandidate[$expressionCursor]), [string]('}'), [StringComparison]::Ordinal))) {
                                continue
                            }
                            if ($nestedBraceDepth -gt 0) {
                                $nestedBraceDepth--
                                continue
                            }

                            $expressionCloseOffset = $expressionCursor
                            break
                        }
                        if ($expressionCloseOffset -ge 0) {
                            break
                        }
                        $candidateSearchOffset = $candidateClosingIndex + 1
                    }

                    if ($expressionCloseOffset -ge 0) {
                        if (-not $PreserveStringContent) {
                            $characters[$index] = ' '
                        }

                        $expressionText = $Text.Substring($expressionStart, $expressionCloseOffset)
                        $sanitizedExpression = Get-CSharpSanitizedText -Text $expressionText -PreserveStringContent:$PreserveStringContent
                        $sanitizedExpression.CopyTo(0, $characters, $expressionStart, $expressionCloseOffset)

                        $expressionClosingIndex = $expressionStart + $expressionCloseOffset
                        if (-not $PreserveStringContent) {
                            $characters[$expressionClosingIndex] = ' '
                        }
                        $index = $expressionClosingIndex + 1
                        continue
                    }
                }
                elseif ($isVerbatimString -and [string]::Equals([string]($current), [string]('"'), [StringComparison]::Ordinal) -and $index + 1 -lt $length -and [string]::Equals([string]($characters[$index + 1]), [string]('"'), [StringComparison]::Ordinal)) {
                    if (-not $PreserveStringContent) {
                        $characters[$index] = ' '
                        $characters[$index + 1] = ' '
                    }
                    $index += 2
                    continue
                }
                elseif ([string]::Equals([string]($current), [string]('"'), [StringComparison]::Ordinal)) {
                    if (-not $PreserveStringContent) {
                        $characters[$index] = ' '
                    }
                    $index++
                    break
                }
                elseif (-not $isVerbatimString -and [string]::Equals([string]($current), [string]('\'), [StringComparison]::Ordinal) -and $index + 1 -lt $length) {
                    if (-not $PreserveStringContent) {
                        $characters[$index] = ' '
                    }
                    $index++
                    if (-not $PreserveStringContent -and (-not [string]::Equals([string]($characters[$index]), [string]("`r"), [StringComparison]::Ordinal)) -and (-not [string]::Equals([string]($characters[$index]), [string]("`n"), [StringComparison]::Ordinal))) {
                        $characters[$index] = ' '
                    }
                    $index++
                    continue
                }

                if (-not $PreserveStringContent -and (-not [string]::Equals([string]($current), [string]("`r"), [StringComparison]::Ordinal)) -and (-not [string]::Equals([string]($current), [string]("`n"), [StringComparison]::Ordinal))) {
                    $characters[$index] = ' '
                }
                $index++
            }
            continue
        }

        $index++
    }

    return -join $characters
}

function Get-LineFindingAtOffset {
    param(
        [Parameter(Mandatory)]
        [string] $Path,

        [Parameter(Mandatory)]
        [string] $Source,

        [Parameter(Mandatory)]
        [int[]] $LineStarts,

        [Parameter(Mandatory)]
        [int] $Offset,

        [Parameter(Mandatory)]
        [string] $Pattern
    )

    $lineIndex = [Array]::BinarySearch($LineStarts, $Offset)
    if ($lineIndex -lt 0) {
        $lineIndex = -$lineIndex - 2
    }
    $lineStart = $LineStarts[$lineIndex]
    $lineEnd = $Source.IndexOfAny([char[]]"`r`n", $lineStart)
    if ($lineEnd -lt 0) { $lineEnd = $Source.Length }
    $lineText = $Source.Substring($lineStart, $lineEnd - $lineStart).Trim()

    return [pscustomobject]@{
        Path = $Path
        Pattern = $Pattern
        Line = $lineIndex + 1
        LineText = $lineText
        LineTextSha256 = Get-LineTextSha256 -LineText $lineText
    }
}

function Get-NervBackendTestDeterminismSourceFindings {
    param(
        [Parameter(Mandatory)] [string] $Path,
        [Parameter(Mandatory)] [AllowEmptyString()] [string] $Source
    )

    $sanitizedCode = Get-CSharpSanitizedText -Text $Source
    $commentSanitizedSource = Get-CSharpSanitizedText -Text $Source -PreserveStringContent
    # The baseline numbers lines from LF, including in CRLF input.
    [int[]] $lineStarts = [regex]::Matches($Source, '(?m)^').Index

    $patternExpressions = @(
        [pscustomobject]@{ Pattern = 'Task.Delay'; Expression = '(?<![\w.])(?:(?:global\s*::\s*)?System\s*\.\s*Threading\s*\.\s*Tasks\s*\.\s*)?Task\s*\.\s*Delay\s*\(' },
        [pscustomobject]@{ Pattern = 'Thread.Sleep'; Expression = '(?<![\w.])(?:(?:global\s*::\s*)?System\s*\.\s*Threading\s*\.\s*)?Thread\s*\.\s*Sleep\s*\(' },
        [pscustomobject]@{ Pattern = 'StaticSetter'; Expression = '(?<![\w.])(?:(?:global\s*::\s*)?System\s*\.\s*)?Environment\s*\.\s*SetEnvironmentVariable\s*\(' },
        [pscustomobject]@{ Pattern = 'StaticSetter'; Expression = '\bValidatorOptions\s*\.\s*Global\b(?:\s*\.\s*[A-Za-z_]\w*)+\s*(?<![=!<>])=(?!=|>)' },
        [pscustomobject]@{ Pattern = 'StaticSetter'; Expression = '\bCultureInfo\s*\.\s*(?:CurrentCulture|CurrentUICulture|DefaultThreadCurrentCulture|DefaultThreadCurrentUICulture)\b\s*(?<![=!<>])=(?!=|>)' },
        [pscustomobject]@{ Pattern = 'StaticSetter'; Expression = '\bThread\s*\.\s*CurrentThread\s*\.\s*(?:CurrentCulture|CurrentUICulture)\b\s*(?<![=!<>])=(?!=|>)' }
    )
    foreach ($patternExpression in $patternExpressions) {
        foreach ($match in [regex]::Matches($sanitizedCode, $patternExpression.Expression)) {
            Get-LineFindingAtOffset -Path $Path -Source $Source -LineStarts $lineStarts -Offset $match.Index -Pattern $patternExpression.Pattern
        }
    }

    $numberExpression = '\d(?:_?\d)*(?:\.\d(?:_?\d)*)?'
    $shortLeaseExpressions = @(
        [pscustomobject]@{ Expression = "(?i)\b\w*(?:Lease|Renew)\w*\b\s*(?:=|:|\()\s*TimeSpan\s*\.\s*FromMilliseconds\s*\(\s*(?<value>$numberExpression)\s*\)"; Limit = [decimal] 1000 },
        [pscustomobject]@{ Expression = "(?i)\b\w*(?:Lease|Renew)\w*\b\s*(?:=|:|\()\s*TimeSpan\s*\.\s*FromSeconds\s*\(\s*(?<value>$numberExpression)\s*\)"; Limit = [decimal] 1 },
        [pscustomobject]@{ Expression = "(?i)\b(?:\w*Lease\w*|\w*Renew\w*)(?:Milliseconds|Ms)\s*=\s*(?<value>$numberExpression)"; Limit = [decimal] 1000 },
        [pscustomobject]@{ Expression = "(?i)\b(?:\w*Lease\w*|\w*Renew\w*)Seconds\s*=\s*(?<value>$numberExpression)"; Limit = [decimal] 1 }
    )
    foreach ($shortLeaseExpression in $shortLeaseExpressions) {
        foreach ($match in [regex]::Matches($sanitizedCode, $shortLeaseExpression.Expression)) {
            $numericValue = [decimal]::Parse(
                $match.Groups['value'].Value.Replace('_', ''),
                [Globalization.CultureInfo]::InvariantCulture
            )
            if ($numericValue -lt $shortLeaseExpression.Limit) {
                Get-LineFindingAtOffset -Path $Path -Source $Source -LineStarts $lineStarts -Offset $match.Index -Pattern 'ShortLease'
            }
        }
    }

    $unreachableExpressions = @(
        '(?i)127\.0\.0\.1\s*:\s*1(?!\d)',
        '(?i)\bPort\s*=\s*1(?=\s*[,;"'']|\s*$)'
    )
    foreach ($expression in $unreachableExpressions) {
        foreach ($match in [regex]::Matches($commentSanitizedSource, $expression)) {
            Get-LineFindingAtOffset -Path $Path -Source $Source -LineStarts $lineStarts -Offset $match.Index -Pattern 'UnreachableAddress'
        }
    }
}
